import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { VttPanelFrameComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndRollSituationComponent } from '@ttrpg-ui/features/dnd/sheet/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
type Situation = DndCharacterModels.Situation.RollSituation;
type AlwaysOnSwitch = DndCharacterModels.Situation.AlwaysOnSwitch;
/**
 * The table's Rolls panel, for one character's rolls from the Actions list: the next roll's mode and what's
 * affecting its rolls (Always on, Use on next roll, Skip next roll, End). The state comes in; the page sends the
 * changes.
 */
@Component({
  selector: 'lib-dnd-vtt-rolls-panel',
  imports: [DndRollSituationComponent, MatButtonToggleModule, MatProgressBarModule, VttPanelFrameComponent],
  templateUrl: './dnd-vtt-rolls-panel.component.html',
  styleUrl: './dnd-vtt-rolls-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttRollsPanelComponent {
  /** whose rolls; null says why there's no one */
  readonly characterName = input<string | null>(null);
  readonly emptyText = input('');
  readonly situation = input<Situation | null>(null);
  readonly loading = input(false);
  readonly nextRoll = input<DndVttModels.Vtt.DndRollMode>('normal');
  readonly used = input<ReadonlySet<string>>(new Set());
  readonly skipped = input<ReadonlySet<string>>(new Set());
  /** the viewer may take effects off */
  readonly canEnd = input(false);
  readonly busy = input(false);
  readonly nextRollChange = output<DndVttModels.Vtt.DndRollMode>();
  readonly useToggle = output<string>();
  readonly skipToggle = output<string>();
  readonly effectEnd = output<{ effectId: string; label: string }>();
  readonly alwaysOnChange = output<{ switch: AlwaysOnSwitch; on: boolean }>();
  readonly dismiss = output<void>();
  protected readonly title = computed(() => {
    const name = this.characterName();
    return name ? `${name}'s rolls` : 'Rolls';
  });
}
