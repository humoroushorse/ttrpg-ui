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
    fight: {
      encounter: DndVttModels.Vtt.VttEncounterSchema | null;
      tokens: ReadonlyMap<string, VttToken<DndVttModels.Vtt.DndTokenData>>;
    } = { encounter: null, tokens: new Map() },
  ): Observable<DndVttAddEffectResult | undefined> {
    const target = playTarget(token);
    const data: DndVttAddEffectData = {
      casters: (gm ? characters : mine).map((character) => ({ id: character.id, name: character.name })),
      gm,
      own: canEditPlay(token, gm, card),
      combatants: (fight.encounter?.combatants ?? []).map((c) => ({ id: c.id, ...combatantFace(c, fight.tokens) })),
      existing: playHealth(token, card)?.effects ?? [],
    };
    return this.dialog
      .open<DndVttAddEffectDialogComponent, DndVttAddEffectData, DndVttModels.Vtt.DndEffectFields>(
        DndVttAddEffectDialogComponent,
        {
          data,
          ariaLabel: 'Add a status',
          width: '34rem',
          maxWidth: '95vw',
          maxHeight: '90vh',
          autoFocus: '.dnd-vtt-effect-form button',
        },
      )
      .afterClosed()
      .pipe(map((effect) => (effect ? { target, effect } : undefined)));
  }
}
