import {
  afterNextRender,
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  viewChild,
  computed,
  effect,
  inject,
  input,
  model,
  OnDestroy,
  output,
  signal,
  ViewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { TableModels } from '@ttrpg-ui/shared/table/models';
import { LayoutModels } from '@ttrpg-ui/shared/layout/models';
import { SharedModels } from '@ttrpg-ui/shared/models';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { SharedTableDynamicHostDirective } from '@ttrpg-ui/shared/table/util';
import { MatSort, MatSortable, MatSortModule, SortDirection } from '@angular/material/sort';
import { MatPaginator, MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { CopySeparator, SharedTableService } from '@ttrpg-ui/shared/table/data-access';
import { groupBy, mergeMap, Subject, takeUntil, timer } from 'rxjs';
import { CdkDragDrop, CdkDrag, CdkDropList, CdkDragPlaceholder, moveItemInArray } from '@angular/cdk/drag-drop';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { Clipboard } from '@angular/cdk/clipboard';
import { Router, RouterLink, UrlTree } from '@angular/router';
import { SharedTableToolsColumnSettingsComponent } from '../shared-table-tools-column-settings/shared-table-tools-column-settings.component';
import { SharedTableToolsDownloadComponent } from '../shared-table-tools-download/shared-table-tools-download.component';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ScrollingModule } from '@angular/cdk/scrolling';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { SharedDatePipe } from '@ttrpg-ui/shared/date/util';
import { toObservable } from '@angular/core/rxjs-interop';
import { debounce, debounceTime } from 'rxjs/operators';
import { SharedTableColumnFilterComponent } from '../shared-table-column-filter/shared-table-column-filter.component';
import { FilterChange, matchesFilter } from '../shared-table-column-filter/column-filter';
import { SharedTableGridDirective } from './shared-table-grid.directive';
import { SharedTableMenuSectionsDirective } from './menu-sections.directive';
import { COPY_LABELS, COPY_SEPARATOR_LABELS, CopyKind, copyText } from './table-copy';

type ColumnDef<T> = TableModels.ColumnDef<T>;

/** ids unique to each table on a page */
let nextTableId = 0;

@Component({
  selector: 'lib-shared-angular-material-table',
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    SharedTableDynamicHostDirective,
    SharedTableToolsColumnSettingsComponent,
    SharedTableToolsDownloadComponent,
    ScrollingModule,
    CdkDropList,
    CdkDrag,
    CdkDragPlaceholder,
    MatTableModule,
    MatSortModule,
    MatPaginatorModule,
    MatIconModule,
    MatMenuModule,
    MatButtonModule,
    MatDividerModule,
    MatTooltipModule,
    MatInputModule,
    MatTableModule,
    MatCheckboxModule,
    MatProgressBarModule,
    MatSelectModule,
    SharedDatePipe,
    SharedTableColumnFilterComponent,
    SharedTableGridDirective,
    SharedTableMenuSectionsDirective,
    RouterLink,
  ],
  templateUrl: './shared-angular-material-table.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './shared-angular-material-table.component.scss',
  host: { '[class.shared-table-fill]': 'fillHeight()' },
})
export class SharedAngularMaterialTableComponent<T> implements AfterViewInit, OnDestroy {
  private onDestroy$ = new Subject<void>();

  private readonly sharedTableService = inject(SharedTableService);

  private readonly sharedNotificationService = inject(SharedNotificationService);

  private readonly router = inject(Router);

  private readonly clipboard = inject(Clipboard);

  private readonly injector = inject(Injector);

  columnDefsChange = output<TableModels.ColumnDef<T>[]>();

  resetColumnDefsClicked = output<boolean>();

  rowClicked = output<T>();

  /** kept for later uses (an inline editor); opening a row is a single click or its link */
  rowDoubleClicked = output<T>();

  /** Where a row opens: its `rowLinkField` cell becomes a link, and a click on the row follows it */
  rowLink = input<((row: T) => string[] | SharedModels.Route.Link) | null>(null);

  rowLinkField = input('name');
  /**
   * The link's accessible name, when its text alone is shared by rows that go to different pages (Fighter in two
   * sources). Start it with the text shown, so speech input still finds it
   */
  rowLinkLabel = input<((row: T) => string) | null>(null);

  /** The right-clicked (or Shift + F10) cell, while its menu is open */
  protected readonly cellMenu = signal<{
    x: number;
    y: number;
    row: T;
    column: ColumnDef<T>;
    cell: HTMLElement;
  } | null>(null);

  protected readonly copyKinds = Object.keys(COPY_LABELS) as CopyKind[];

  protected readonly copyLabels = COPY_LABELS;

  protected readonly copySeparators = Object.keys(COPY_SEPARATOR_LABELS) as CopySeparator[];

  protected readonly copySeparatorLabels = COPY_SEPARATOR_LABELS;

  protected readonly copySeparator = this.sharedTableService.copySeparator;

  /** for the keys hint above the table */
  protected readonly keyboardInTable = signal(false);

  protected readonly copySeparatorLabelId = `shared-table-copy-separator-${nextTableId++}`;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private readonly document = inject(DOCUMENT);

  private readonly cellMenuTrigger = viewChild('cellMenuTrigger', { read: MatMenuTrigger });

  dataQa = input('SharedAngularMaterialTable');

  tableHeader = input('');

  loading = input(false);

  columnDefs = input<TableModels.ColumnDef<T>[]>([]);

  tableColumnDefs = signal<TableModels.ColumnDef<T>[]>([]);

  /** the table's own width is a phone's (or a narrow panel's): pins other than keepPinned aren't drawn */
  protected readonly compact = signal(false);

  /**
   * The columns as drawn. Compact, only keepPinned ones are pinned; worked out here, so the saved layout keeps its
   * pins and they come back when there's room
   */
  protected readonly shownColumnDefs = computed<TableModels.ColumnDef<T>[]>(() =>
    this.compact()
      ? this.tableColumnDefs()
          .map((c) => ({ ...c, pinned: c.keepPinned ? (c.pinned ?? 'right') : undefined }))
          .sort(this.sortPinned)
      : this.tableColumnDefs(),
  );

  displayedColumns = computed<string[]>(() =>
    this.shownColumnDefs()
      .filter((c) => !c.hide)
      .map((c) => c.field),
  );

  data = input<T[]>([]);

  /** `data` is one page fetched by the parent, which also renders the paginator */
  serverSidePagination = input<boolean>(false);

  stickyHeader = input<boolean>(true);
  /**
   * Grow into the parent's free height and scroll inside, instead of the 400px cap.
   * The parent has to be a flex column with a height (or `min-h-0` down the chain).
   */
  fillHeight = input<boolean>(false);

  dataSource = new MatTableDataSource<T>([]);

  selectedPageSize = this.sharedTableService.selectedPageSize;

  showFirstLastButtons = this.sharedTableService.showFirstLastButtons;

  pageSizeOptions = this.sharedTableService.getPageSizeOptions();

  globalFilter = signal('');

  /**
   * AG Grid's filter model, keyed by column id. Bind it to a store for server-side tables
   * (`[filterModel]` + `(filterModelChange)`); left unbound, the table filters its own rows.
   */
  filterModel = model<SharedModels.Store.Filters>({});

  /** One column's sort (AG Grid's sort model item). Server-side tables send it to the API. */
  sortModel = model<SharedModels.Store.Sort | null>(null);

  protected readonly columnId = TableModels.columnId;

  protected readonly columnFilterName = TableModels.columnFilterName;

  // what the rows are filtered by here: server-side tables only search the page they hold
  private readonly combinedFilter = computed(() =>
    JSON.stringify({ global: this.globalFilter(), filters: this.serverSidePagination() ? {} : this.filterModel() }),
  );

  /** Column filter edits, each column applied after its own delay (typing waits, picks don't) */
  private readonly filterEdits = new Subject<FilterChange & { colId: string }>();

  @ViewChild(MatPaginator) paginator!: MatPaginator;
  @ViewChild(MatSort) sort!: MatSort;

  constructor() {
    effect(() => {
      this.dataSource.data = this.data() ?? [];
    });

    // compact by its own width, so a table in a narrow panel behaves as on a phone; jsdom (tests) has no
    // ResizeObserver, and the table stays as wide as it's drawn there
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let widths: ResizeObserver | null = null;
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      widths = new ResizeObserver(([entry]) =>
        this.compact.set(LayoutModels.Screen.screenProfile(entry.contentRect.width) === 'compact'),
      );
      widths.observe(host);
    });
    inject(DestroyRef).onDestroy(() => widths?.disconnect());

    // a right-click while the cell menu is open lands on its backdrop: pass it on to the cell under it
    const reopen = (event: MouseEvent) => this.reopenCellMenu(event);
    this.document.addEventListener('contextmenu', reopen, true);
    inject(DestroyRef).onDestroy(() => this.document.removeEventListener('contextmenu', reopen, true));

    effect(() => {
      this.tableColumnDefs.set(this.columnDefs().sort(this.sortPinned));
    });

    toObservable(this.combinedFilter)
      .pipe(debounceTime(this.sharedTableService.getFilterDebounceTime()()), takeUntil(this.onDestroy$))
      .subscribe((combined) => {
        this.dataSource.filter = combined;
      });

    this.filterEdits
      .pipe(
        groupBy((edit) => edit.colId),
        mergeMap((edits) => edits.pipe(debounce((edit) => timer(edit.debounceMs)))),
        takeUntil(this.onDestroy$),
      )
      .subscribe(({ colId, model }) => this.setColumnFilter(colId, model));
  }

  private sortPinned(a: TableModels.ColumnDef<T>, b: TableModels.ColumnDef<T>) {
    if (a.pinned === 'left' && b.pinned !== 'left') {
      return -1;
    } else if (b.pinned === 'left' && a.pinned !== 'left') {
      return 1;
    } else if (a.pinned === 'right' && b.pinned !== 'right') {
      return 1;
    } else if (a.pinned !== 'right' && b.pinned === 'right') {
      return -1;
    } else {
      return 0; // Maintain order if both columns are on the same side
    }
  }

  ngAfterViewInit() {
    this.dataSource.filterPredicate = (row: T, filter: string) => {
      const { global, filters } = JSON.parse(filter) as { global: string; filters: SharedModels.Store.Filters };
      if (
        global &&
        !Object.values(row as object)
          .join(' ')
          .toLowerCase()
          .includes(global)
      )
        return false;
      return Object.entries(filters).every(([colId, model]) => {
        const columnDef = this.tableColumnDefs().find((c) => TableModels.columnId(c) === colId);
        return !columnDef || matchesFilter(this.getValue(columnDef, row), model);
      });
    };

    // server-side tables get their page sorted by the API, so the rows stay as given
    if (!this.serverSidePagination()) {
      this.dataSource.paginator = this.paginator;
      this.dataSource.sort = this.sort;
    }

    this.sort.sortChange.pipe(takeUntil(this.onDestroy$)).subscribe(({ active, direction }) => {
      this.sortModel.set(active && direction ? { colId: active, sort: direction } : null);
      if (this.dataSource.paginator) {
        this.dataSource.paginator.firstPage();
      }
    });
  }

  ngOnDestroy(): void {
    this.onDestroy$.next();
    this.onDestroy$.complete();
  }

  drop(event: CdkDragDrop<TableModels.ColumnDef<T>[]>) {
    const previousColumnIndex: number =
      this.tableColumnDefs().findIndex((c) => c.field === this.displayedColumns()[event.previousIndex]) ?? -1;
    const currentColumnIndex: number =
      this.tableColumnDefs().findIndex((c) => c.field === this.displayedColumns()[event.currentIndex]) ?? -1;
    const columnDefs = this.tableColumnDefs();
    moveItemInArray(columnDefs, previousColumnIndex, currentColumnIndex);
    // compact, the pins aren't drawn, so a drop beside one doesn't take it on
    if (!this.compact() && currentColumnIndex < this.tableColumnDefs().length - 1) {
      if (columnDefs[currentColumnIndex + 1].pinned === 'left') {
        columnDefs[currentColumnIndex].pinned = 'left';
      }
    }
    if (!this.compact() && currentColumnIndex > 0) {
      if (columnDefs[currentColumnIndex - 1].pinned === 'right') {
        columnDefs[currentColumnIndex].pinned = 'right';
      }
    }
    this.tableColumnDefs.set([...columnDefs.sort(this.sortPinned)]);
    this.onColumnDefsChange(this.tableColumnDefs());
  }

  onPage(event: PageEvent) {
    this.sharedTableService.setSelectedPageSize(event.pageSize);
  }

  private onColumnDefsChange(columnDefs: TableModels.ColumnDef<T>[]) {
    this.columnDefsChange.emit(columnDefs);
  }

  /** A column's values in the rows held, for set filters that list none */
  public getUniqueColumnValues(columnDef: ColumnDef<T>): string[] {
    const values = (this.dataSource.data || []).map((row) => this.getValue(columnDef, row));
    return [...new Set(values.filter((v) => v != null && v !== '').map(String))].sort();
  }

  onFilterChanged(columnDef: ColumnDef<T>, change: FilterChange): void {
    this.filterEdits.next({ ...change, colId: TableModels.columnId(columnDef) });
  }

  clearFilter(columnDef: ColumnDef<T>): void {
    this.setColumnFilter(TableModels.columnId(columnDef), null);
  }

  protected readonly hasFilters = computed(() => Object.keys(this.filterModel()).length > 0);

  /** Clears every column filter (the table search box is separate) */
  resetFilters(): void {
    this.filterModel.set({});
  }

  private setColumnFilter(colId: string, filter: SharedModels.Store.Filter | null): void {
    const { [colId]: _removed, ...rest } = this.filterModel();
    if (!filter && !_removed) return;
    this.filterModel.set(filter ? { ...rest, [colId]: filter } : rest);
  }

  updateTableColumnDefs(columnDefs: TableModels.ColumnDef<T>[]) {
    this.tableColumnDefs.set(columnDefs);
    this.onColumnDefsChange(this.tableColumnDefs());
  }

  pinColumn(columnDef: TableModels.ColumnDef<T>, pinned: TableModels.SharedTablePinned) {
    // columnDef.pinned = pinned;
    // this.tableColumnDefs.set([...this.tableColumnDefs().sort(this.sortPinned)])
    this.tableColumnDefs.update((columnDefs: TableModels.ColumnDef<T>[]) =>
      columnDefs.map((c) => (c.field === columnDef.field ? { ...c, pinned } : c)).sort(this.sortPinned),
    );

    this.onColumnDefsChange(this.tableColumnDefs());
  }

  sortColumn(columnDef: TableModels.ColumnDef<T>, sort: SortDirection) {
    if (sort) {
      this.sort.sort(<MatSortable>{ id: columnDef.field, start: sort, disableClear: true });
    } else {
      this.sort.sort({ id: '', start: sort, disableClear: false });
      this.sort.direction = sort;
    }
  }

  hideColumn(columnDef: TableModels.ColumnDef<T>) {
    // a hidden column can't show its filter, so drop it
    if (this.filterModel()[TableModels.columnId(columnDef)]) {
      this.clearFilter(columnDef);
      this.sharedNotificationService.openSnackBar(
        `Filter for "${columnDef.headerName ?? columnDef.field}" cleared when column was hidden.`,
      );
    }

    // Hide the column
    this.tableColumnDefs.update((columnDefs: TableModels.ColumnDef<T>[]) =>
      columnDefs.map((c) => (c.field === columnDef.field ? { ...c, hide: true } : c)),
    );
    this.onColumnDefsChange(this.tableColumnDefs());
  }

  applyGlobalFilter(event: Event) {
    const filterValue = (event.target as HTMLInputElement).value.trim().toLowerCase();
    this.globalFilter.set(filterValue);
  }

  clearGlobalFilter() {
    this.globalFilter.set('');
  }

  /** What a cell shows: `valueFormatter` over the value, or the value */
  getDisplayValue(column: ColumnDef<T>, rowData: T) {
    const value = this.getValue(column, rowData);
    return column.valueFormatter ? column.valueFormatter({ value, data: rowData }) : value;
  }

  /** A click on a linked row (not on a control in it, nor the end of a text selection) opens it */
  onRowClick(event: MouseEvent, row: T): void {
    this.rowClicked.emit(row);
    const link = this.rowLink();
    const target = event.target as HTMLElement;
    if (!link || target.closest('a, button, input, mat-checkbox') || window.getSelection()?.toString()) return;
    if (event.metaKey || event.ctrlKey) {
      window.open(this.router.serializeUrl(this.rowUrl(row)), '_blank', 'noopener');
    } else {
      void this.router.navigateByUrl(this.rowUrl(row));
    }
  }

  protected rowUrl(row: T): UrlTree {
    const link = this.rowLink()!(row);
    if (Array.isArray(link)) return this.router.createUrlTree(link);
    return this.router.createUrlTree([...link.commands], { queryParams: link.queryParams });
  }

  /** The cell's copy menu; Shift + right-click leaves the browser's own menu */
  onCellMenu(event: MouseEvent, row: T, column: ColumnDef<T>): void {
    if (event.shiftKey && event.button === 2) return;
    event.preventDefault();
    const cell = event.currentTarget as HTMLElement;
    // from the keyboard (button 0): under the cell
    const box = cell.getBoundingClientRect();
    const [x, y] = event.button === 2 ? [event.clientX, event.clientY] : [box.left, box.bottom];
    this.cellMenu.set({ x, y, row, column, cell });
    // already open (on another cell): it moves there and stays open, rather than closing and opening again
    afterNextRender(
      () => {
        const trigger = this.cellMenuTrigger();
        if (trigger?.menuOpen) trigger.updatePosition();
        else trigger?.openMenu();
      },
      { injector: this.injector },
    );
  }

  copy(kind: CopyKind): void {
    const menu = this.cellMenu();
    if (!menu) return;
    const columns = this.displayedColumns()
      .map((field) => this.tableColumnDefs().find((c) => c.field === field))
      .filter((c): c is ColumnDef<T> => !!c);
    const rows = this.dataSource.connect().value;
    const { text, done } = copyText(kind, columns, menu.column, menu.row, rows, this.copySeparator());
    const copied = this.clipboard.copy(text);
    this.sharedNotificationService.openSnackBar(copied ? done : "Couldn't copy: the browser refused");
  }

  setCopySeparator(separator: CopySeparator): void {
    this.sharedTableService.setCopySeparator(separator);
  }

  private reopenCellMenu(event: MouseEvent): void {
    // isTrusted: the event this sends the cell comes back through here too
    if (!this.cellMenu() || !event.isTrusted || event.button !== 2 || event.shiftKey) return;
    const cell = this.document
      .elementsFromPoint(event.clientX, event.clientY)
      .find(
        (element) => element instanceof HTMLTableCellElement && element.tagName === 'TD' && this.host.contains(element),
      );
    if (!cell) return;
    event.preventDefault();
    event.stopPropagation();
    const { clientX, clientY } = event;
    cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX, clientY }));
  }

  /** Back to the cell it was opened on, so the keys go on from there */
  onCellMenuClosed(): void {
    this.cellMenu()?.cell.focus();
    this.cellMenu.set(null);
  }

  getValue(column: ColumnDef<T>, rowData: T, useValueGetter = true) {
    if (useValueGetter && column.valueGetter) {
      return column.valueGetter(rowData);
    }
    return (rowData as Record<string, unknown>)[column.field];
  }
}
