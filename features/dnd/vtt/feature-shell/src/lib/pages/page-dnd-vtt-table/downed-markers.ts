import { effect, untracked } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttDownAnswer, DndVttDownDialogComponent, DndVttDownDialogService } from '@ttrpg-ui/features/dnd/vtt/ui';

/**
 * The DMs' prompt for each marker in the fight that drops to 0, one at a time. Closed unanswered when
 * another DM already took it out. Call in an injection context.
 */
export function promptDownedMarkers(
  store: InstanceType<typeof DndVttTableStore>,
  dialogs: DndVttDownDialogService,
): void {
  let open: { combatantId: string; ref: MatDialogRef<DndVttDownDialogComponent, DndVttDownAnswer> } | null = null;
  effect(() => {
    const pending = store.pendingDown();
    untracked(() => {
      if (open && !pending.some((d) => d.combatant_id === open?.combatantId)) open.ref.close();
      const next = pending[0];
      if (open || !next || store.role() !== 'gm') return;
      const ref = dialogs.open(store.tokens().get(next.token_id)?.name ?? '');
      open = { combatantId: next.combatant_id, ref };
      ref.afterClosed().subscribe((answer) => {
        open = null;
        store.dismissDown(next.combatant_id);
        // removing the token takes its combatant with it
        if (answer === 'delete') store.removeToken(next.token_id);
        else if (answer === 'remove') store.leaveFight(next.combatant_id);
      });
    });
  });
}
