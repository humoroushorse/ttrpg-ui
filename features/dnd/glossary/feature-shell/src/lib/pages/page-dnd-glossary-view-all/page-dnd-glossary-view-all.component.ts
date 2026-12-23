import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { pageMeta } from '@ttrpg-ui/shared/core/util';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { SharedPaginatorComponent } from '@ttrpg-ui/shared/pagination/ui';
import { TableModels } from '@ttrpg-ui/shared/table/models';
import { SharedAngularMaterialTableComponent } from '@ttrpg-ui/shared/table/ui';
import { reconcileLayout, toSavedLayout } from '@ttrpg-ui/shared/table/util';
import { titleWords } from '@ttrpg-ui/shared/util';
import { DndReadingEntry, DndReadingListComponent } from '@ttrpg-ui/features/dnd/catalog/ui';
import { DndGlossaryModels } from '@ttrpg-ui/features/dnd/glossary/models';
import { DndGlossaryApiService, DndGlossaryStore } from '@ttrpg-ui/features/dnd/glossary/data-access';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';

type Glossary = DndGlossaryModels.Glossary.GlossarySchema;
type Column = TableModels.ColumnDef<Glossary>;

/** Where the user's column order, widths and hidden columns are saved */
const LAYOUT_KEY = 'PageDndGlossaryViewAllComponent.columnDefs';
/** Reading or Table, kept per browser */
const VIEW_KEY = 'PageDndGlossaryViewAllComponent.view';

type Category = DndGlossaryModels.Glossary.GlossaryCategory;
type View = 'reading' | 'table';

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
    field: 'category',
    headerName: 'Category',
    cellDataType: 'text',
    valueFormatter: ({ value }) => titleWords(String(value ?? '')),
    sortable: true,
    filter: 'appSetColumnFilter',
    filterParams: { values: [...DndGlossaryModels.Glossary.GLOSSARY_CATEGORIES] },
  },
  {
    field: 'source',
    headerName: 'Source',
    headerTooltip: 'The book it is printed in',
    cellDataType: 'text',
    // the value stays the source object; the cell shows "PHB (2024)"
    valueFormatter: ({ value, data }) => `${(value as Glossary['source']).name_short} (${data.dnd_version_year})`,
    // the API sorts it by short name, then edition: PHB (2014) before PHB (2024)
    sortable: true,
  },
  {
    field: 'dnd_version_year',
    headerName: 'Edition',
    cellDataType: 'date',
    dateFormat: 'y',
    // mid-year so a timezone shift can't roll it into the previous year
    valueGetter: (glossary: Glossary) => new Date(glossary.dnd_version_year, 6, 1),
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
 * The rules glossary: every entry to read in full under its name, by letter, or the table; a search over names and
 * then text, and the categories, narrow either
 */
@Component({
  selector: 'lib-page-dnd-glossary-view-all',
  imports: [
    DndReadingListComponent,
    MatButtonModule,
    MatButtonToggleModule,
    MatCardModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    SharedAngularMaterialTableComponent,
    SharedPaginatorComponent,
  ],
  templateUrl: './page-dnd-glossary-view-all.component.html',
  styleUrl: './page-dnd-glossary-view-all.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // fills the page height so the table scrolls inside; 30rem floor for short screens
  host: { class: 'flex min-h-120 flex-1 flex-col gap-2' },
})
export class PageDndGlossaryViewAllComponent {
  private readonly localStorage = inject(SharedLocalStorageService);
  private readonly api = inject(DndGlossaryApiService);
  protected readonly store = inject(DndGlossaryStore);
  protected columnDefs: Column[] = reconcileLayout(this.localStorage.get(LAYOUT_KEY), DEFAULT_COLUMN_DEFS);
  /** a row opens its page (the name cell is the link) */
  protected readonly rowLink = DndGlossaryModels.Glossary.glossaryRoute;
  protected readonly rowLinkLabel = DndCatalogModels.Catalog.catalogLinkLabel;

  protected readonly view = signal<View>(this.localStorage.get<View>(VIEW_KEY) ?? 'reading');
  protected readonly search = signal('');
  protected readonly category = signal<Category | 'all'>('all');
  protected readonly categories = DndGlossaryModels.Glossary.GLOSSARY_CATEGORIES;
  protected readonly categoryLabel = titleWords;

  /** every entry with its text, for reading */
  protected readonly all = rxResource({ stream: () => this.api.getAll() });

  /** names that match first, then entries whose text does */
  protected readonly reading = computed<DndReadingEntry[]>(() => {
    const term = this.search().trim().toLowerCase();
    const category = this.category();
    const entries = (this.all.hasValue() ? this.all.value() : []).filter(
      (entry) => category === 'all' || entry.category === category,
    );
    const byName = entries.filter((entry) => !term || entry.name.toLowerCase().includes(term));
    const byText = term
      ? entries.filter((entry) => !byName.includes(entry) && plain(entry.description).includes(term))
      : [];
    return [...byName, ...byText].map((entry) => ({
      id: entry.id,
      name: entry.name,
      link: DndGlossaryModels.Glossary.glossaryRoute(entry),
      tag: `${titleWords(entry.category)} · ${entry.dnd_version_year}`,
      html: entry.description,
      levels: entry.levels,
    }));
  });

  /** text matches go after the letters: grouping them by letter would hide that they're there for their text */
  protected readonly byLetter = computed(() => !this.search().trim());

  constructor() {
    pageMeta(() => ({
      title: ['Rules Glossary'],
      description: 'The D&D rules glossary: actions, areas of effect, attitudes, hazards and the rest, to read.',
    }));
    // the table's filters follow the search and the category
    effect(() => {
      const term = this.search().trim();
      const category = this.category();
      untracked(() => {
        const rest = Object.fromEntries(
          Object.entries(this.store.filters()).filter(([column]) => column !== 'name' && column !== 'category'),
        );
        this.store.setFilters({
          ...rest,
          ...(term ? { name: { filterType: 'text' as const, type: 'contains' as const, filter: term } } : {}),
          ...(category === 'all' ? {} : { category: { filterType: 'set' as const, values: [category] } }),
        });
      });
    });
  }

  protected setView(view: View): void {
    this.view.set(view);
    this.localStorage.set(VIEW_KEY, view);
  }

  onColumnDefsChange(columnDefs: Column[]): void {
    this.localStorage.set(LAYOUT_KEY, toSavedLayout(columnDefs));
  }

  onResetColumnDefsClicked(): void {
    this.columnDefs = [...DEFAULT_COLUMN_DEFS];
    this.localStorage.remove(LAYOUT_KEY);
  }
}
