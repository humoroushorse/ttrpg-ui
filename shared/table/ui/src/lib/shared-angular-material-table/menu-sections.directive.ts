import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { MatMenu } from '@angular/material/menu';

/** Marks the fields above a menu's items (a column's filter) */
export const MENU_FIELDS = 'data-menu-fields';

// Tab stops only: a listbox's other options and a toggle group's unpicked toggles are reached with the arrows
const FIELD = [
  'input:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled])',
  'mat-select:not([aria-disabled="true"])',
  'button:not([disabled]):not([tabindex="-1"])',
  '[tabindex="0"]',
].join(', ');

/**
 * A menu with fields (a column's filter) above its items. Arrow keys move among the items, as in any menu;
 * Tab and Shift + Tab move between the fields and the items (a menu's own Tab would close it); Esc closes.
 * Opening it puts focus in the first field, so typing filters straight away.
 */
@Directive({
  selector: '[libSharedTableMenuSections]',
  host: { '(keydown)': 'onKey($event)' },
})
export class SharedTableMenuSectionsDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly menu = inject(MatMenu, { optional: true });

  constructor() {
    // the menu puts focus in itself once open (its first item, or its panel after a click): the first field takes
    // it then, whenever that is
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const panel = this.host.closest<HTMLElement>('.mat-mdc-menu-panel') ?? this.host;
      const take = (): void => {
        const first = this.fields()[0];
        if (!first || first.contains(document.activeElement)) return;
        panel.removeEventListener('focusin', take);
        first.focus();
      };
      if (panel.contains(document.activeElement)) take();
      else panel.addEventListener('focusin', take);
      destroyRef.onDestroy(() => panel.removeEventListener('focusin', take));
    });
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') return;
    const target = event.target as HTMLElement;
    const fields = this.fields();
    if (target.closest(`[${MENU_FIELDS}]`)) {
      const edge = event.shiftKey ? fields[0] : fields[fields.length - 1];
      if (event.key === 'Tab' && (target === edge || target.contains(edge ?? null) || edge?.contains(target))) {
        event.preventDefault();
        // past the last field, the first item; before the first field, the last item
        this.focusItem(event.shiftKey ? 'last' : 'first');
      }
      // the rest stays in the fields: the menu would jump to an item, or close on Tab
      event.stopPropagation();
      return;
    }
    if (event.key === 'Tab' && fields.length) {
      event.preventDefault();
      event.stopPropagation();
      (event.shiftKey ? fields[fields.length - 1] : fields[0]).focus();
    }
  }

  /**
   * The menu's focusFirstItem() does nothing while focus is in its panel (the fields are), so the item is
   * focused itself; a menu item's focus() also tells the menu, so the arrow keys go on from it
   */
  private focusItem(end: 'first' | 'last'): void {
    const items = this.menu?._directDescendantItems.filter((item) => !item.disabled) ?? [];
    (end === 'first' ? items[0] : items[items.length - 1])?.focus('keyboard');
  }

  private fields(): HTMLElement[] {
    const area = this.host.querySelector(`[${MENU_FIELDS}]`);
    if (!area) return [];
    // visible ones only: a filter shows its second value field only for "in range"
    return Array.from(area.querySelectorAll<HTMLElement>(FIELD)).filter((field) => field.offsetParent !== null);
  }
}
