import { DestroyRef, Directive, inject, output } from '@angular/core';

/** the first repeat comes after this, then one every REPEAT_MS */
const DELAY_MS = 400;
const REPEAT_MS = 50;
/** a step's size with Shift held, as with the keys */
const SHIFT_STEP = 10;

/**
 * A button that repeats while held: one step on press, then 20 a second. Emits each step's size: 1, or
 * 10 while Shift is held (pressing or letting go of Shift mid-hold changes it). Enter and Space give one
 * step (a keyboard click). Use it instead of (click).
 */
@Directive({
  selector: '[libVttHold]',
  host: {
    '(pointerdown)': 'start($event)',
    '(pointerup)': 'stop()',
    '(pointerleave)': 'stop()',
    '(pointercancel)': 'stop()',
    '(click)': 'onClick($event)',
    // a long press on touch would otherwise open the menu
    '(contextmenu)': '$event.preventDefault()',
    '(window:keydown)': 'onShift($event)',
    '(window:keyup)': 'onShift($event)',
  },
})
export class VttHoldDirective {
  readonly libVttHold = output<number>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private shift = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  protected start(event: PointerEvent): void {
    if (event.button !== 0) return;
    this.stop();
    this.shift = event.shiftKey;
    this.step();
    // eslint-disable-next-line no-restricted-globals -- the hold delay before repeating; cleared on release and destroy
    this.timer = setTimeout(() => this.tick(), DELAY_MS);
  }

  protected stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** a click from the keyboard has no pointer behind it (detail 0); a pointer's was handled on press */
  protected onClick(event: MouseEvent): void {
    if (event.detail !== 0) return;
    this.shift = event.shiftKey;
    this.step();
  }

  protected onShift(event: KeyboardEvent): void {
    if (event.key === 'Shift') this.shift = event.type === 'keydown';
  }

  private step(): void {
    this.libVttHold.emit(this.shift ? SHIFT_STEP : 1);
  }

  private tick(): void {
    this.step();
    // eslint-disable-next-line no-restricted-globals -- the repeat rate while held; cleared on release and destroy
    this.timer = setTimeout(() => this.tick(), REPEAT_MS);
  }
}
