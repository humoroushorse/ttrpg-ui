import { afterEveryRender, DestroyRef, Directive, ElementRef, inject, output } from '@angular/core';

/** What a cell's own controls are; inside the grid they're reached with Enter, not Tab */
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not(td):not(th)';

/** The element Enter acts on in a cell: the row's link, a header's column options */
export const GRID_PRIMARY = 'data-grid-primary';

/**
 * Keyboard navigation for a table, roughly the WAI-ARIA data grid pattern: the whole table is one Tab
 * stop, and the arrow keys move between cells (header row included).
 *  - Arrows: one cell; Home, End: the row's ends; Ctrl + Home, Ctrl + End: the first and last cell;
 *    Page Up, Page Down: the first and last row
 *  - Enter: a header's column options; in a cell with its own controls (an actions column), into them, where
 *    Left and Right move between them and Esc goes back to the cell; in any other cell, the row's link.
 *    Space on a sortable header sorts it (Material's own)
 *  - Shift + F10 or the menu key: the cell's menu (the table's `contextmenu` handler)
 * Focus is roving: one cell has tabindex 0, so Tab comes back to where it left. The DOM is set after
 * each render, not through bindings, so Material's own tabindex (the sort header's) is overridden.
 */
@Directive({
  selector: 'table[libSharedTableGrid]',
  host: { role: 'grid', '(focusin)': 'onFocus($event)', '(focusout)': 'onBlur($event)' },
})
export class SharedTableGridDirective {
  private readonly table = inject<ElementRef<HTMLTableElement>>(ElementRef).nativeElement;
  /** A cell has focus from the keyboard (not a click), so the page can say which keys do what */
  readonly keyboardFocus = output<boolean>();
  private row = 0;
  private column = 0;

  constructor() {
    afterEveryRender({ write: () => this.sync() });
    // before the cells' own handlers: a sort header would sort on the Enter that opens its options
    const onKey = (event: KeyboardEvent) => this.onKey(event);
    this.table.addEventListener('keydown', onKey, true);
    inject(DestroyRef).onDestroy(() => this.table.removeEventListener('keydown', onKey, true));
  }

  protected onBlur(event: FocusEvent): void {
    if (!(event.relatedTarget instanceof Node) || !this.table.contains(event.relatedTarget))
      this.keyboardFocus.emit(false);
  }

  protected onFocus(event: FocusEvent): void {
    const target = event.target as HTMLElement;
    this.keyboardFocus.emit(target.matches(':focus-visible'));
    const cell = target.closest('td, th');
    if (!(cell instanceof HTMLTableCellElement) || !this.table.contains(cell)) return;
    const row = cell.parentElement as HTMLTableRowElement;
    const rows = this.rows();
    this.row = Math.max(rows.indexOf(row), 0);
    this.column = cell.cellIndex;
    this.sync();
  }

  private onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    // typing in a field (a filter in a header) keeps its keys
    if (target.closest('input, select, textarea, [contenteditable="true"]')) return;
    const cell = target.closest('td, th');
    if (!(cell instanceof HTMLTableCellElement)) return;
    if (target !== cell && this.withinControls(event, cell, target)) return;
    const rows = this.rows();
    const last = rows.length - 1;
    const width = (row: number) => (rows[row]?.cells.length ?? 1) - 1;
    let { row, column } = this;
    switch (event.key) {
      case 'ArrowRight':
        column = Math.min(column + 1, width(row));
        break;
      case 'ArrowLeft':
        column = Math.max(column - 1, 0);
        break;
      case 'ArrowDown':
        row = Math.min(row + 1, last);
        break;
      case 'ArrowUp':
        row = Math.max(row - 1, 0);
        break;
      case 'Home':
        [row, column] = [event.ctrlKey || event.metaKey ? 0 : row, 0];
        break;
      case 'End':
        row = event.ctrlKey || event.metaKey ? last : row;
        column = width(row);
        break;
      case 'PageUp':
        row = 0;
        break;
      case 'PageDown':
        row = last;
        break;
      case 'Enter':
        if (target !== cell) return; // a control in the cell answers its own Enter
        this.stop(event);
        this.activate(cell);
        return;
      case ' ':
        // on a body cell it does nothing (it would scroll the list); a header's sorts, as Material has it
        if (target === cell && cell.tagName === 'TD') event.preventDefault();
        return;
      case 'F10':
        if (!event.shiftKey) return;
        this.stop(event);
        this.openMenu(cell);
        return;
      case 'ContextMenu':
        this.stop(event);
        this.openMenu(cell);
        return;
      default:
        return;
    }
    this.stop(event);
    this.row = row;
    this.column = Math.min(column, width(row));
    this.sync();
    this.cellAt(this.row, this.column)?.focus();
  }

  private stop(event: KeyboardEvent): void {
    event.preventDefault();
    event.stopPropagation();
  }

  /** Keys on a control inside a cell; true when handled here */
  private withinControls(event: KeyboardEvent, cell: HTMLTableCellElement, target: HTMLElement): boolean {
    if (event.key === 'Escape') {
      this.stop(event);
      cell.focus();
      return true;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return false;
    const controls = this.controls(cell);
    const at = controls.findIndex((control) => control === target || control.contains(target));
    const next = controls[at + (event.key === 'ArrowRight' ? 1 : -1)];
    // past the first or last control, on to the next cell
    if (at < 0 || !next) return false;
    this.stop(event);
    next.focus();
    return true;
  }

  /**
   * A cell's own primary (a header's options, the name cell's link), else into its controls, else the
   * row's link: Enter on a cell with buttons never opens the row
   */
  private activate(cell: HTMLTableCellElement): void {
    const own = cell.querySelector<HTMLElement>(`[${GRID_PRIMARY}]`);
    if (own) {
      own.click();
      return;
    }
    const controls = this.controls(cell);
    if (controls.length) {
      controls[0].focus();
      return;
    }
    (cell.parentElement as HTMLTableRowElement).querySelector<HTMLElement>(`a[${GRID_PRIMARY}]`)?.click();
  }

  private controls(cell: HTMLTableCellElement): HTMLElement[] {
    return Array.from(cell.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (control) => !control.hasAttribute('disabled') && control.offsetParent !== null,
    );
  }

  /** The browser opens no menu from Shift + F10 on macOS; the same event the mouse sends, from the keyboard */
  private openMenu(cell: HTMLTableCellElement): void {
    cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 0 }));
  }

  private rows(): HTMLTableRowElement[] {
    return Array.from(this.table.rows).filter((row) => row.cells.length > 0);
  }

  private cellAt(row: number, column: number): HTMLTableCellElement | null {
    return this.rows()[row]?.cells[column] ?? null;
  }

  /** One cell is the Tab stop; every other cell, and every control inside one, is out of the Tab order */
  private sync(): void {
    const rows = this.rows();
    if (!rows.length) return;
    this.row = Math.min(this.row, rows.length - 1);
    this.column = Math.min(this.column, rows[this.row].cells.length - 1);
    rows.forEach((row, r) => {
      Array.from(row.cells).forEach((cell, c) => {
        const tabIndex = r === this.row && c === this.column ? '0' : '-1';
        if (cell.getAttribute('tabindex') !== tabIndex) cell.setAttribute('tabindex', tabIndex);
        for (const control of Array.from(cell.querySelectorAll<HTMLElement>(FOCUSABLE))) {
          if (control.getAttribute('tabindex') !== '-1') control.setAttribute('tabindex', '-1');
        }
      });
    });
  }
}
