import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  Cell,
  VTT_SYSTEM,
  VttCoverRule,
  VttMeasureKind,
  VttMeasureSettings,
  VttShapeOrigin,
  VttShare,
} from '@ttrpg-ui/shared/vtt/models';
import { shapeRules } from '@ttrpg-ui/shared/vtt/util';
const KINDS: readonly { kind: VttMeasureKind; label: string; icon: string }[] = [
  { kind: 'squares', label: 'Measure squares', icon: 'grid_on' },
  { kind: 'terrain', label: 'Measure with difficult terrain', icon: 'terrain' },
  { kind: 'path', label: "Path, round what's in the way", icon: 'route' },
  { kind: 'ruler', label: 'Ruler', icon: 'straighten' },
  { kind: 'circle', label: 'Circle', icon: 'radio_button_unchecked' },
  { kind: 'cone', label: 'Cone', icon: 'change_history' },
  { kind: 'square', label: 'Square', icon: 'crop_square' },
];
const PARTS: readonly { key: 'squares' | 'outline'; label: string }[] = [
  { key: 'squares', label: 'The squares they cover' },
  { key: 'outline', label: 'Their outline' },
];
const ORIGINS: readonly { value: VttShapeOrigin; label: string }[] = [
  { value: 'corner', label: 'A grid corner' },
  { value: 'middle', label: 'The middle of a square' },
];
const COVERS: readonly { value: VttCoverRule; label: string }[] = [
  { value: 'center', label: 'Its middle is inside' },
  { value: 'half', label: 'Half of it is inside' },
  { value: 'moves', label: "It's within range, counted in moves" },
];
const STEPS: Readonly<Record<string, Cell>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};
/**
 * The measure tool's flyout: which measure, whether it stays after letting go, how shapes show and snap (the game's
 * rules until the viewer picks), Clear, and the keyboard's way to measure, a cell cursor (arrows move it, Space
 * starts a measure there and then adds stops, Backspace drops the last, Esc clears). The page keeps the cursor and
 * the measure; this says what was asked for.
 */
@Component({
  selector: 'lib-vtt-measure-bar',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  templateUrl: './vtt-measure-bar.component.html',
  styleUrl: './vtt-measure-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VttMeasureBarComponent {
  readonly settings = input.required<VttMeasureSettings>();
  /** where the keyboard's cursor is and what it measures ("row 4, column 7, 20 ft"); empty while it isn't focused */
  readonly cursorLabel = input('');
  /** DMs: whose measures they may clear besides their own (kept ones); empty: Clear takes the viewer's alone */
  readonly others = input<readonly { userId: string; name: string }[]>([]);
  readonly settingsChange = output<Partial<VttMeasureSettings>>();
  readonly measureClear = output<void>();
  readonly otherClear = output<string>();
  readonly everyoneClear = output<void>();
  readonly cursorFocus = output<void>();
  readonly cursorBlur = output<void>();
  readonly cursorMove = output<Cell>();
  /** Space: a measure from the cursor, or a stop on the one going */
  readonly cursorStart = output<void>();
  /** Backspace: the last stop taken away */
  readonly cursorBack = output<void>();
  protected readonly kinds = KINDS;
  protected readonly parts = PARTS;
  protected readonly origins = ORIGINS;
  protected readonly covers = COVERS;
  private readonly system = inject(VTT_SYSTEM);
  /** where shapes start and what they cover now: the viewer's pick, or the game's */
  protected readonly rules = computed(() => shapeRules(this.settings(), this.system));
  /** who may see the measure, in the game's words for its game masters */
  protected readonly shares = computed<readonly { value: VttShare; label: string; icon: string }[]>(() => [
    { value: 'everyone', label: 'Everyone', icon: 'groups' },
    { value: 'gms', label: `Me and the ${this.system.gms ?? 'GMs'}`, icon: 'supervisor_account' },
    { value: 'self', label: 'Only me', icon: 'person' },
  ]);
  protected readonly share = computed(
    () => this.shares().find((option) => option.value === this.settings().share) ?? this.shares()[2],
  );
  /** squares or outline; turning off the one shown shows the other */
  protected toggle(part: 'squares' | 'outline'): void {
    const other = part === 'squares' ? 'outline' : 'squares';
    const on = !this.settings()[part];
    this.settingsChange.emit(on || this.settings()[other] ? { [part]: on } : { [part]: false, [other]: true });
  }
  protected onKey(event: KeyboardEvent): void {
    const step = STEPS[event.key];
    if (step) this.cursorMove.emit(step);
    else if (event.key === ' ') this.cursorStart.emit();
    else if (event.key === 'Backspace') this.cursorBack.emit();
    else if (event.key === 'Escape') this.measureClear.emit();
    else return;
    event.preventDefault();
    // Space would also start panning, and Esc clear the selection
    event.stopPropagation();
  }
}
