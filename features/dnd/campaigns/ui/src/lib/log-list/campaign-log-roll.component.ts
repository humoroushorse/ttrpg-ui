import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { LogEntryView } from './log-entry-view';

/**
 * A roll's card in the log: what it was for, each die in a box, the total, a natural 20 or 1 called out, and where
 * each part came from on request. Its own component, with its own styles, so the log list stays under the style
 * budget
 */
@Component({
  selector: 'lib-dnd-campaign-log-roll',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './campaign-log-roll.component.html',
  styleUrl: './campaign-log-roll.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCampaignLogRollComponent {
  readonly view = input.required<LogEntryView>();
  /** Whether the parts' sources show */
  readonly expanded = input(false);
  readonly toggled = output<void>();
}
