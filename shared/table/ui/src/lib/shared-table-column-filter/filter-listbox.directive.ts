import { afterEveryRender, Directive, ElementRef, inject } from '@angular/core';

/** typed letters within this long of each other are one search ("1/" finds 1/8, not 10) */
const TYPE_AHEAD_MS = 600;

/**
 * A list of values to pick from as one Tab stop (the WAI-ARIA listbox): the arrow keys move between its
 * `[role="option"]` children, Home and End go to the ends, and typing jumps to the next option that starts
 * with what was typed. Tab enters on the last option it left, or the first picked one, or the first. Each
 * option picks itself on Space or Enter, with `tabindex="-1"` (this sets the one Tab stop).
 */
@Directive({
  selector: '[libSharedTableFilterListbox]',
  host: { role: 'listbox', '(keydown)': 'onKey($event)', '(focusin)': 'onFocus($event)' },
})
export class SharedTableFilterListboxDirective {
  private readonly list = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private active: HTMLElement | null = null;
  private typed = '';
  private typedAt = 0;

  constructor() {
    afterEveryRender({ write: () => this.sync() });
  }

  protected onFocus(event: FocusEvent): void {
    const option = (event.target as HTMLElement).closest<HTMLElement>('[role="option"]');
    if (option) {
      this.active = option;
      this.sync();
    }
  }

  protected onKey(event: KeyboardEvent): void {
    const options = this.options();
    if (!options.length) return;
    const at = Math.max(options.indexOf(this.active ?? options[0]), 0);
    let next: HTMLElement | undefined;
    if (event.key === 'ArrowDown') next = options[Math.min(at + 1, options.length - 1)];
    else if (event.key === 'ArrowUp') next = options[Math.max(at - 1, 0)];
    else if (event.key === 'Home') next = options[0];
    else if (event.key === 'End') next = options[options.length - 1];
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      next = this.typeAhead(event.key, options, at);
    }
    if (!next) return;
    event.preventDefault();
    this.active = next;
    this.sync();
    next.focus();
  }

  private typeAhead(key: string, options: HTMLElement[], at: number): HTMLElement | undefined {
    const now = Date.now();
    this.typed = now - this.typedAt < TYPE_AHEAD_MS ? this.typed + key.toLowerCase() : key.toLowerCase();
    this.typedAt = now;
    const label = (option: HTMLElement) => (option.textContent ?? '').trim().toLowerCase();
    // the same letter again moves on to the next match; a longer search may stay on this one
    const start = this.typed.length > 1 ? at : at + 1;
    const ordered = [...options.slice(start), ...options.slice(0, start)];
    return ordered.find((option) => label(option).startsWith(this.typed));
  }

  private options(): HTMLElement[] {
    return Array.from(this.list.querySelectorAll<HTMLElement>('[role="option"]'));
  }

  /** One option is the Tab stop */
  private sync(): void {
    const options = this.options();
    if (!options.length) return;
    if (!this.active || !options.includes(this.active)) {
      this.active = options.find((o) => o.getAttribute('aria-selected') === 'true') ?? options[0];
    }
    for (const option of options) {
      const tabIndex = option === this.active ? '0' : '-1';
      if (option.getAttribute('tabindex') !== tabIndex) option.setAttribute('tabindex', tabIndex);
    }
  }
}
