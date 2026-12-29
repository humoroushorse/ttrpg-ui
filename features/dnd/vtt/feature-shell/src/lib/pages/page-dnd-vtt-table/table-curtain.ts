import { computed, inject, Injectable } from '@angular/core';
import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttAddEffectService, DndVttCurtainDialogService } from '@ttrpg-ui/features/dnd/vtt/ui';
import { tableParty } from './table-party';

/** The DM's curtain on the table page: the DM's dialog and banner, and a curtained player's own cards */
@Injectable()
export class TableCurtain {
  private readonly store = inject(DndVttTableStore);
  private readonly dialog = inject(DndVttCurtainDialogService);
  private readonly addEffectDialog = inject(DndVttAddEffectService);

  private readonly players = computed(() =>
    this.store
      .members()
      .filter((member) => member.role !== 'dm')
      .map((member) => ({ userId: member.user_id, name: member.username ?? 'Unnamed player' })),
  );

  /** DMs: "Players see the curtain", and how many of them when it's lifted for some */
  readonly banner = computed(() => {
    const curtain = this.store.curtain();
    if (this.store.role() !== 'gm' || !curtain.down) return null;
    const lifted = curtain.lifted_user_ids?.length ?? 0;
    const players = this.players().length;
    return lifted && players ? `${players - lifted} of ${players} players see the curtain` : 'Players see the curtain';
  });

  /** With the members loaded fresh: DM tools loads them only when it opens */
  open(): void {
    this.store.loadMembers(() =>
      this.dialog.open(this.players(), this.store.curtain()).subscribe((choice) => {
        if (choice) this.store.setCurtain(choice.down, choice.liftedUserIds);
      }),
    );
  }

  lift(): void {
    this.store.setCurtain(false);
  }

  /** Behind the curtain: a status on one of the player's own characters */
  addStatus(token: VttToken<DndVttModels.Vtt.DndTokenData>, card: DndVttModels.Vtt.VttCharacterCardSchema): void {
    this.addEffectDialog.open(token, false, card, tableParty(this.store)).subscribe((result) => {
      if (result) this.store.addEffect(result.target, result.effect);
    });
  }
}
