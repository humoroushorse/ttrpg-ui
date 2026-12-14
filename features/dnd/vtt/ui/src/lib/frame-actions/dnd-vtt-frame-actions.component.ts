import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

/** Action, Bonus action and Reaction: each opens what the character or marker can do with it */
@Component({
  selector: 'lib-dnd-vtt-frame-actions',
  imports: [MatButtonModule],
  template: `<div class="dnd-vtt-frame-actions" role="group" aria-label="What it can do">
    <button mat-stroked-button type="button" (click)="listOpen.emit('action')">Action</button>
    <button mat-stroked-button type="button" (click)="listOpen.emit('bonus_action')">Bonus action</button>
    <button mat-stroked-button type="button" (click)="listOpen.emit('reaction')">Reaction</button>
  </div>`,
  styleUrl: './dnd-vtt-frame-actions.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttFrameActionsComponent {
  readonly listOpen = output<DndVttModels.Spells.DndTurnUse>();
}
