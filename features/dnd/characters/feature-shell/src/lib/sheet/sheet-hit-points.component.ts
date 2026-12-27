import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { DndSheetHealthComponent } from '@ttrpg-ui/features/dnd/sheet/ui';
import { DndSheetPlay } from './sheet-play';

/** The sheet's hit point controls beside its Max HP, for whoever may change them, at the current level */
@Component({
  selector: 'lib-dnd-sheet-hit-points',
  imports: [DndSheetHealthComponent],
  template: `
    @if (play.editable() && play.health(); as health) {
      <lib-dnd-sheet-health
        [health]="health"
        [maxHp]="maxHp()"
        [busy]="play.busy()"
        [canUndo]="play.canUndo()"
        [canRevive]="!!play.card()?.can_revive"
        (healthChange)="play.changeHealth($event)"
        (undo)="play.undo()"
        (rollSave)="play.rollSave($event)"
        (revive)="play.revive()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetHitPointsComponent {
  protected readonly play = inject(DndSheetPlay);
  /** the sheet's, for a card that leaves it out */
  readonly maxHp = input<number | null>(null);
}
