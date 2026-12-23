import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * A message over the stage (opening the table, no scene yet, the table is gone), in a card at its middle; or,
 * curtained, the player's own cards over the empty stage, scrolling when there are many
 */
@Component({
  selector: 'lib-dnd-vtt-table-message',
  template: `<div [class]="curtained() ? 'dnd-vtt-message-plain' : 'dnd-vtt-message-card'"><ng-content /></div>`,
  styleUrl: './table-message.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.dnd-vtt-curtained]': 'curtained()',
    // read out as it changes: opening, waiting for a scene
    '[attr.role]': "live() ? 'status' : null",
  },
})
export class DndVttTableMessageComponent {
  readonly curtained = input(false);
  readonly live = input(false);
}
