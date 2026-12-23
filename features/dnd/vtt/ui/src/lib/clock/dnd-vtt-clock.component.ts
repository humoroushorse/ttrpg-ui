import { LiveAnnouncer } from '@angular/cdk/a11y';
import { A11yModule } from '@angular/cdk/a11y';
import { CdkConnectedOverlay, CdkOverlayOrigin } from '@angular/cdk/overlay';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { form, FormField, required, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSliderModule } from '@angular/material/slider';
import { MatTimepickerModule, MatTimepickerOption } from '@angular/material/timepicker';
import { SharedFormRules } from '@ttrpg-ui/shared/forms/util';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
type Clock = DndVttModels.Dice.VttClockSchema;
type Part = DndVttModels.Dice.DndDayPart;
const STEP = 15;
const LAST_MINUTE = 24 * 60 - STEP;
/** a time of day as the timepicker holds one: any date, that hour and minute */
const dateOf = (minute: number) => new Date(2000, 0, 1, Math.floor(minute / 60), minute % 60);
const minuteOf = (date: Date) => date.getHours() * 60 + date.getMinutes();
/** the part a minute is in: the last to start by then, or the day's last, which runs past midnight */
const partAt = (parts: readonly Part[], minute: number): Part | undefined =>
  [...parts].reverse().find((part) => part.start <= minute) ?? parts.at(-1);
/**
 * The campaign's time of day in the table's top bar: a sun button naming the day and its part, opening a panel. DMs
 * set it there (a part of the day, Next, the slider or the timepicker, in quarter hours, and the day); players see
 * it. A new part of the day is announced.
 */
@Component({
  selector: 'lib-dnd-vtt-clock',
  imports: [
    A11yModule,
    CdkConnectedOverlay,
    CdkOverlayOrigin,
    FormField,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSliderModule,
    MatTimepickerModule,
  ],
  // here, not in the app's providers: the app's would put Material's date code in the start-up bundle
  providers: [provideNativeDateAdapter()],
  templateUrl: './dnd-vtt-clock.component.html',
  styleUrl: './dnd-vtt-clock.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttClockComponent {
  readonly clock = input.required<Clock>();
  /** the campaign's, sorted by start */
  readonly parts = input<readonly Part[]>(DndVttModels.Dice.DND_DAY_PARTS_DEFAULT);
  readonly gm = input(false);
  readonly clockSet = output<{ day?: number; minute?: number; exact?: boolean }>();
  readonly clockNext = output<void>();
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  protected readonly open = signal(false);
  /** the browser's way to write a time: 18:30, or 6:30 PM */
  private readonly timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  protected readonly timeText = (minute: number) => this.timeFormat.format(dateOf(minute));
  /** Material's icons for the hour: twilight in the dawn and dusk parts, the sun between, the moon after */
  protected readonly icon = computed(() => {
    const { minute } = this.clock();
    const parts = this.parts();
    const role = partAt(parts, minute)?.role;
    if (role === 'dawn' || role === 'dusk') return 'wb_twilight';
    const dawn = parts.find((part) => part.role === 'dawn')?.start ?? 5 * 60;
    const dusk = parts.find((part) => part.role === 'dusk')?.start ?? 17 * 60;
    if (minute >= dawn && minute < dusk) return 'wb_sunny';
    // before midnight the evening's moon, after it the small hours'
    return minute >= dusk ? 'nightlight' : 'bedtime';
  });
  protected readonly label = computed(() => {
    const { day, part, exact, minute } = this.clock();
    return exact ? `Day ${day}, ${part}, ${this.timeText(minute)}` : `Day ${day}, ${part}`;
  });
  /** where the slider is while it's dragged, so its part shows before it's let go */
  protected readonly sliding = linkedSignal(() => this.clock().minute);
  protected readonly slidingPart = computed(() => partAt(this.parts(), this.sliding())?.name ?? '');
  /** the slider's label and what a screen reader hears: "18:30, Twilight" */
  protected readonly sliderText = (minute: number) => {
    const part = partAt(this.parts(), minute)?.name;
    return part ? `${this.timeText(minute)}, ${part}` : this.timeText(minute);
  };
  /** every quarter hour, a part's start with its name */
  protected readonly options = computed<MatTimepickerOption<Date>[]>(() => {
    const starts = new Map(this.parts().map((part) => [part.start, part.name]));
    return Array.from({ length: LAST_MINUTE / STEP + 1 }, (_, i) => {
      const minute = i * STEP;
      const name = starts.get(minute);
      return { value: dateOf(minute), label: name ? `${this.timeText(minute)} · ${name}` : this.timeText(minute) };
    });
  });
  protected readonly fields = linkedSignal(() => ({
    day: this.clock().day as number | null,
    time: dateOf(this.clock().minute) as Date | null,
  }));
  protected readonly clockForm = form(this.fields, (fields) => {
    required(fields.day);
    SharedFormRules.wholeNumber(fields.day, { min: 1, max: 100_000 });
    required(fields.time);
    validate(fields.time, ({ value }) => {
      const time = value();
      return time && time.getMinutes() % STEP !== 0 ? { kind: 'quarterHour' } : undefined;
    });
  });
  constructor() {
    const announcer = inject(LiveAnnouncer);
    let seen: string | null = null;
    effect(() => {
      const { day, part } = this.clock();
      const key = `${part}, day ${day}`;
      untracked(() => {
        if (seen !== null && seen !== key) void announcer.announce(key, 'polite');
        seen = key;
      });
    });
  }
  protected toggle(): void {
    this.open.set(!this.open());
  }
  protected close(refocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    if (refocus) this.trigger().nativeElement.focus();
  }
  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    this.close(true);
  }
  protected pickPart(part: Part): void {
    this.clockSet.emit({ minute: part.start, exact: false });
  }
  protected slid(minute: number): void {
    this.clockSet.emit({ minute, exact: true });
  }
  protected setDay(): void {
    const field = this.clockForm.day();
    field.markAsTouched();
    const day = field.value();
    if (field.valid() && day !== null && day !== this.clock().day) this.clockSet.emit({ day });
  }
  protected setTime(): void {
    const field = this.clockForm.time();
    field.markAsTouched();
    const time = field.value();
    if (field.valid() && time) this.clockSet.emit({ minute: minuteOf(time), exact: true });
  }
}
