import { Injectable, inject, type Signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { map, Observable } from 'rxjs';
import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { combatantFace } from '../combat';
import { canEditPlay, playHealth, playTarget } from '../play';
import { type DndAddEffectData, openAddEffectDialog } from '@ttrpg-ui/features/dnd/play/ui';

export interface DndVttAddEffectResult {
  target: DndVttModels.Vtt.DndPlayTarget;
  effect: DndVttModels.Vtt.DndEffectFields;
}

/** One effect for several tokens: each character once, however many of its tokens were picked */
export interface DndVttAddEffectsResult {
  targets: DndVttModels.Vtt.DndPlayTarget[];
  effect: DndVttModels.Vtt.DndEffectFields;
}

type Token = VttToken<DndVttModels.Vtt.DndTokenData>;
type Fight = { encounter: DndVttModels.Vtt.VttEncounterSchema | null; tokens: ReadonlyMap<string, Token> };
type Character = DndCampaignModels.Campaigns.CampaignCharacter;
export interface DndVttAddEffectParty {
  characters: readonly Character[];
  mine: readonly Character[];
  gives: Signal<readonly DndCampaignModels.Campaigns.CampaignGive[]>;
  /** by character */
  concentrations: ReadonlyMap<string, string>;
}
function casters(party: DndVttAddEffectParty, gm: boolean): DndAddEffectData['casters'] {
  return (gm ? party.characters : party.mine).map((character) => ({
    id: character.id,
    name: character.name,
    concentratingOn: party.concentrations.get(character.id) ?? null,
  }));
}
/** a player's: what the others' characters keep up, to join on what the player plays */
function heldByOthers(party: DndVttAddEffectParty, gm: boolean): DndAddEffectData['held'] {
  if (gm) return [];
  const mine = new Set(party.mine.map((c) => c.id));
  return party.characters.flatMap((character) => {
    const spellName = party.concentrations.get(character.id);
    return spellName && !mine.has(character.id)
      ? [{ casterId: character.id, casterName: character.name, spellName }]
      : [];
  });
}

/**
 * Opens the add-status dialog for a token, with what the viewer may offer: the casters they can name
 * and whether the effect is on something they play.
 */
@Injectable({ providedIn: 'root' })
export class DndVttAddEffectService {
  private readonly dialog = inject(MatDialog);

  open(
    token: VttToken<DndVttModels.Vtt.DndTokenData>,
    gm: boolean,
    card: DndVttModels.Vtt.VttCharacterCardSchema | null,
    party: DndVttAddEffectParty,
    fight: Fight = { encounter: null, tokens: new Map() },
  ): Observable<DndVttAddEffectResult | undefined> {
    const target = playTarget(token);
    const data: DndAddEffectData = {
      casters: casters(party, gm),
      held: heldByOthers(party, gm),
      gives: party.gives,
      gm,
      own: canEditPlay(token, gm, card),
      combatants: (fight.encounter?.combatants ?? []).map((c) => ({ id: c.id, ...combatantFace(c, fight.tokens) })),
      existing: playHealth(token, card)?.effects ?? [],
    };
    return this.openWith(data).pipe(map((effect) => (effect ? { target, effect } : undefined)));
  }

  /** The same dialog for the tokens selected; "on what they play" only when it is for every one */
  openForMany(
    tokens: readonly Token[],
    gm: boolean,
    party: DndVttAddEffectParty,
    fight: Fight,
  ): Observable<DndVttAddEffectsResult | undefined> {
    const targets = new Map<string, DndVttModels.Vtt.DndPlayTarget>();
    for (const token of tokens) {
      const target = playTarget(token);
      targets.set('character_id' in target ? `c:${target.character_id}` : `t:${target.token_id}`, target);
    }
    const data: DndAddEffectData = {
      casters: casters(party, gm),
      held: heldByOthers(party, gm),
      gives: party.gives,
      gm,
      own: tokens.every((token) => canEditPlay(token, gm, null)),
      combatants: (fight.encounter?.combatants ?? []).map((c) => ({ id: c.id, ...combatantFace(c, fight.tokens) })),
      // each has its own; a warning for one would be wrong for the rest
      existing: [],
      title: `Add a status to ${tokens.length} tokens`,
    };
    return this.openWith(data).pipe(map((effect) => (effect ? { targets: [...targets.values()], effect } : undefined)));
  }

  private openWith(data: DndAddEffectData): Observable<DndVttModels.Vtt.DndEffectFields | undefined> {
    return openAddEffectDialog(this.dialog, data);
  }
}
