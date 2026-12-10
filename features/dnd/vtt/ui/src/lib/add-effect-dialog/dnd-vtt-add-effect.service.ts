import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { map, Observable } from 'rxjs';
import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { combatantFace } from '../combat';
import { canEditPlay, playHealth, playTarget } from '../play';
import { DndVttAddEffectData, DndVttAddEffectDialogComponent } from './dnd-vtt-add-effect-dialog.component';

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
    characters: readonly DndCampaignModels.Campaigns.CampaignCharacter[],
    mine: readonly DndCampaignModels.Campaigns.CampaignCharacter[],
    fight: Fight = { encounter: null, tokens: new Map() },
  ): Observable<DndVttAddEffectResult | undefined> {
    const target = playTarget(token);
    const data: DndVttAddEffectData = {
      casters: (gm ? characters : mine).map((character) => ({ id: character.id, name: character.name })),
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
    characters: readonly DndCampaignModels.Campaigns.CampaignCharacter[],
    mine: readonly DndCampaignModels.Campaigns.CampaignCharacter[],
    fight: Fight,
  ): Observable<DndVttAddEffectsResult | undefined> {
    const targets = new Map<string, DndVttModels.Vtt.DndPlayTarget>();
    for (const token of tokens) {
      const target = playTarget(token);
      targets.set('character_id' in target ? `c:${target.character_id}` : `t:${target.token_id}`, target);
    }
    const data: DndVttAddEffectData = {
      casters: (gm ? characters : mine).map((character) => ({ id: character.id, name: character.name })),
      gm,
      own: tokens.every((token) => canEditPlay(token, gm, null)),
      combatants: (fight.encounter?.combatants ?? []).map((c) => ({ id: c.id, ...combatantFace(c, fight.tokens) })),
      // each has its own; a warning for one would be wrong for the rest
      existing: [],
      title: `Add a status to ${tokens.length} tokens`,
    };
    return this.openWith(data).pipe(map((effect) => (effect ? { targets: [...targets.values()], effect } : undefined)));
  }

  private openWith(data: DndVttAddEffectData): Observable<DndVttModels.Vtt.DndEffectFields | undefined> {
    return this.dialog
      .open<DndVttAddEffectDialogComponent, DndVttAddEffectData, DndVttModels.Vtt.DndEffectFields>(
        DndVttAddEffectDialogComponent,
        {
          data,
          ariaLabel: data.title ?? 'Add a status',
          width: '34rem',
          maxWidth: '95vw',
          maxHeight: '90vh',
          autoFocus: '.dnd-vtt-effect-form button',
        },
      )
      .afterClosed();
  }
}
