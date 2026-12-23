import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { pageMeta } from '@ttrpg-ui/shared/core/util';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { SharedPaginatorComponent } from '@ttrpg-ui/shared/pagination/ui';
import { TableModels } from '@ttrpg-ui/shared/table/models';
import { SharedAngularMaterialTableComponent } from '@ttrpg-ui/shared/table/ui';
import { reconcileLayout, toSavedLayout } from '@ttrpg-ui/shared/table/util';
import { DndReadingEntry, DndReadingListComponent } from '@ttrpg-ui/features/dnd/catalog/ui';
import { DndConditionModels } from '@ttrpg-ui/features/dnd/conditions/models';
import { DndConditionApiService, DndConditionsStore } from '@ttrpg-ui/features/dnd/conditions/data-access';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';

type Condition = DndConditionModels.Conditions.ConditionSchema;
type Column = TableModels.ColumnDef<Condition>;

/** Where the user's column order, widths and hidden columns are saved */
const LAYOUT_KEY = 'PageDndConditionsViewAllComponent.columnDefs';
/** Reading or Table, and the edition, kept per browser */
const VIEW_KEY = 'PageDndConditionsViewAllComponent.view';
const EDITION_KEY = 'PageDndConditionsViewAllComponent.edition';

type View = 'reading' | 'table';
type Edition = 'all' | 2014 | 2024;

/** an entry's text as words, for searching it */
const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').toLowerCase();

// one column per field the API returns; `filter: true` picks the filter from cellDataType, and a
// column the API can't sort or filter on says `sortable: false` and leaves `filter` out.
// Each field here must be in the API service's LIST_FIELDS, or its cells come back empty.
const DEFAULT_COLUMN_DEFS: Column[] = [
  { field: 'id', headerName: 'ID', cellDataType: 'text', sortable: false, pinned: 'left', hide: true },
  { field: 'name', headerName: 'Name', cellDataType: 'text', sortable: true, filter: true, pinned: 'left' },
  { field: 'slug', headerName: 'Slug', cellDataType: 'text', sortable: true, filter: true, hide: true },
  {
    field: 'source',
    headerName: 'Source',
    headerTooltip: 'The book it is printed in',
    cellDataType: 'text',
    // the value stays the source object; the cell shows "PHB (2024)"
    valueFormatter: ({ value, data }) => `${(value as Condition['source']).name_short} (${data.dnd_version_year})`,
    // the API sorts it by short name, then edition: PHB (2014) before PHB (2024)
    sortable: true,
  },
  {
    field: 'dnd_version_year',
    headerName: 'Edition',
    cellDataType: 'date',
    dateFormat: 'y',
    // mid-year so a timezone shift can't roll it into the previous year
    valueGetter: (condition: Condition) => new Date(condition.dnd_version_year, 6, 1),
    sortable: true,
    filter: 'agDateColumnFilter',
    filterParams: { appGranularity: 'year', filterOptions: ['equals', 'inRange'] },
  },
  {
    field: 'is_unearthed_arcana',
    headerName: 'Is UA',
    headerTooltip: 'Unearthed Arcana (playtest material)',
    cellDataType: 'boolean',
    sortable: true,
    filter: true,
    hide: true,
  },
  {
    field: 'is_homebrew',
    headerName: 'Is Homebrew',
    cellDataType: 'boolean',
    sortable: true,
    filter: true,
    hide: true,
  },
];

/**
 * The conditions: each to read in full under its name (Exhaustion with its levels), or the table; a search over names
 * and then text, and the edition, narrow either
 */
@Component({
  selector: 'lib-page-dnd-conditions-view-all',
  imports: [
    DndReadingListComponent,
    MatButtonModule,
    MatButtonToggleModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SharedAngularMaterialTableComponent,
    SharedPaginatorComponent,
  ],
  templateUrl: './page-dnd-conditions-view-all.component.html',
  styleUrl: './page-dnd-conditions-view-all.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // fills the page height so the table scrolls inside; 30rem floor for short screens
  host: { class: 'flex min-h-120 flex-1 flex-col gap-2' },
})
export class PageDndConditionsViewAllComponent {
  private readonly localStorage = inject(SharedLocalStorageService);
  private readonly api = inject(DndConditionApiService);
  protected readonly store = inject(DndConditionsStore);
  protected columnDefs: Column[] = reconcileLayout(this.localStorage.get(LAYOUT_KEY), DEFAULT_COLUMN_DEFS);
  /** a row opens its page (the name cell is the link) */
  protected readonly rowLink = DndConditionModels.Conditions.conditionRoute;
  protected readonly rowLinkLabel = DndCatalogModels.Catalog.catalogLinkLabel;

  protected readonly view = signal<View>(this.localStorage.get<View>(VIEW_KEY) ?? 'reading');
  protected readonly search = signal('');
  protected readonly edition = signal<Edition>(this.localStorage.get<Edition>(EDITION_KEY) ?? 2024);

  /** every condition with its text, for reading */
  protected readonly all = rxResource({ stream: () => this.api.getAll() });

  /** names that match first, then conditions whose text does */
  protected readonly reading = computed<DndReadingEntry[]>(() => {
    const term = this.search().trim().toLowerCase();
    const edition = this.edition();
    const entries = (this.all.hasValue() ? this.all.value() : []).filter(
      (entry) => edition === 'all' || entry.dnd_version_year === edition,
    );
    const byName = entries.filter((entry) => !term || entry.name.toLowerCase().includes(term));
    const byText = term
      ? entries.filter((entry) => !byName.includes(entry) && plain(entry.description).includes(term))
      : [];
    return [...byName, ...byText].map((entry) => ({
      id: entry.id,
      name: entry.name,
      link: DndConditionModels.Conditions.conditionRoute(entry),
      tag: `${entry.source.name_short} (${entry.dnd_version_year})`,
      html: entry.description,
      levels: entry.levels,
    }));
  });

  constructor() {
    pageMeta(() => ({
      title: ['Conditions'],
      description: 'The D&D conditions (Blinded, Charmed, Exhaustion and the rest), to read.',
    }));
    // the table's filters follow the search and the edition
    effect(() => {
      const term = this.search().trim();
      const edition = this.edition();
      untracked(() => {
        const rest = Object.fromEntries(
          Object.entries(this.store.filters()).filter(([column]) => column !== 'name' && column !== 'dnd_version_year'),
        );
        this.store.setFilters({
          ...rest,
          ...(term ? { name: { filterType: 'text' as const, type: 'contains' as const, filter: term } } : {}),
          ...(edition === 'all'
            ? {}
            : {
                dnd_version_year: {
                  filterType: 'date' as const,
                  type: 'equals' as const,
                  dateFrom: `${edition}-01-01`,
                  dateTo: null,
                },
              }),
        });
      });
    });
  }

  protected setView(view: View): void {
    this.view.set(view);
    this.localStorage.set(VIEW_KEY, view);
  }

  protected setEdition(edition: Edition): void {
    this.edition.set(edition);
    this.localStorage.set(EDITION_KEY, edition);
  }

  onColumnDefsChange(columnDefs: Column[]): void {
    this.localStorage.set(LAYOUT_KEY, toSavedLayout(columnDefs));
  }

  onResetColumnDefsClicked(): void {
    this.columnDefs = [...DEFAULT_COLUMN_DEFS];
    this.localStorage.remove(LAYOUT_KEY);
  }
}
