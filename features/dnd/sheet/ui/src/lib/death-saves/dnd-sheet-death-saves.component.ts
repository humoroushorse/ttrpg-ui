import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type SaveKind = 'successes' | 'failures';
type Saves = NonNullable<DndVttModels.Vtt.VttTokenHealthSchema['death_saves']>;

const SAVE_NOUNS: Record<SaveKind, string> = { successes: 'success', failures: 'failure' };

/**
 * A downed character's death saves, on its sheet and its token card: the pips (set by hand), Roll death save and
 * Stabilize while dying; "Stable" once it is; "Dead" and Revive for whoever may bring it back
 */
@Component({
  selector: 'lib-dnd-sheet-death-saves',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './dnd-sheet-death-saves.component.html',
  styleUrl: './dnd-sheet-death-saves.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetDeathSavesComponent {
  readonly saves = input.required<Saves>();
  /** the viewer may change them (its DMs and whoever plays it) */
  readonly editable = input(false);
  readonly canRevive = input(false);
  readonly busy = input(false);
  /** a pip set by hand, as health.update's fields */
  readonly savesChange = output<DndVttModels.Vtt.DndHealthChange>();
  readonly roll = output<void>();
  readonly stabilize = output<void>();
  readonly revive = output<void>();

  protected readonly saveKinds: readonly SaveKind[] = ['successes', 'failures'];
  protected readonly pips = [1, 2, 3];

  /** a pip clicked: up to it, or one fewer when it's the last one set */
  protected onPip(kind: SaveKind, pip: number): void {
    const now = this.saves()[kind];
    const next = now === pip ? pip - 1 : pip;
    this.savesChange.emit(kind === 'successes' ? { death_successes: next } : { death_failures: next });
  }

  /** "Death save success 2 of 3" */
  protected pipLabel(kind: SaveKind, pip: number): string {
    return `Death save ${SAVE_NOUNS[kind]} ${pip} of 3`;
  }
}
