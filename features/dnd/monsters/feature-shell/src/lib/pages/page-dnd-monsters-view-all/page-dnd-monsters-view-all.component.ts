import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { pageMeta } from '@ttrpg-ui/shared/core/util';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { SharedPaginatorComponent } from '@ttrpg-ui/shared/pagination/ui';
import { TableModels } from '@ttrpg-ui/shared/table/models';
import { SharedAngularMaterialTableComponent } from '@ttrpg-ui/shared/table/ui';
import { reconcileLayout, toSavedLayout } from '@ttrpg-ui/shared/table/util';
import { DndMonsterModels } from '@ttrpg-ui/features/dnd/monsters/models';
import { DndMonstersStore } from '@ttrpg-ui/features/dnd/monsters/data-access';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';

type Monster = DndMonsterModels.Monsters.MonsterSchema;
type Column = TableModels.ColumnDef<Monster>;

/** Where the user's column order, widths and hidden columns are saved */
const LAYOUT_KEY = 'PageDndMonstersViewAllComponent.columnDefs';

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
    valueFormatter: ({ value, data }) => `${(value as Monster['source']).name_short} (${data.dnd_version_year})`,
    // the API sorts it by short name, then edition: PHB (2014) before PHB (2024)
    sortable: true,
  },
  {
    field: 'dnd_version_year',
    headerName: 'Edition',
    cellDataType: 'date',
    dateFormat: 'y',
    // mid-year so a timezone shift can't roll it into the previous year
    valueGetter: (monster: Monster) => new Date(monster.dnd_version_year, 6, 1),
    sortable: true,
    filter: 'agDateColumnFilter',
    filterParams: { appGranularity: 'year', filterOptions: ['equals', 'inRange'] },
  },
  {
    field: 'challenge_rating',
    headerName: 'CR',
    headerTooltip: 'Challenge rating',
    cellDataType: 'text',
    // stored as text ("1/4"); the API sorts it as a number
    sortable: true,
    filter: 'appSetColumnFilter',
    filterParams: { values: [...DndMonsterModels.Monsters.CHALLENGE_RATINGS] },
  },
  { field: 'xp', headerName: 'XP', cellDataType: 'number', sortable: true, filter: true, hide: true },
  {
    field: 'size',
    headerName: 'Size',
    cellDataType: 'text',
    valueFormatter: ({ value }) => (value as string[]).join(' or '),
    // "Small or Medium" is found by either and sorts with the Small ones
    sortable: true,
    filter: 'appSetColumnFilter',
    filterParams: { values: [...DndMonsterModels.Monsters.MONSTER_SIZES] },
  },
  {
    field: 'creature_type',
    headerName: 'Type',
    cellDataType: 'text',
    sortable: true,
    filter: 'appSetColumnFilter',
    filterParams: { values: [...DndMonsterModels.Monsters.CREATURE_TYPES] },
  },
  { field: 'armor_class', headerName: 'AC', cellDataType: 'number', sortable: true, filter: true },
  { field: 'hit_points', headerName: 'HP', cellDataType: 'number', sortable: true, filter: true },
  {
    field: 'is_srd',
    headerName: 'In SRD',
    headerTooltip: 'In the System Reference Document: the ones the table can place',
    cellDataType: 'boolean',
    sortable: true,
    filter: true,
  },
  {
    field: 'is_summon',
    headerName: 'Is Summon',
    headerTooltip: 'A creature a spell summons',
    cellDataType: 'boolean',
    sortable: true,
    filter: true,
    hide: true,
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

@Component({
  selector: 'lib-page-dnd-monsters-view-all',
  imports: [
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    SharedAngularMaterialTableComponent,
    SharedPaginatorComponent,
  ],
  templateUrl: './page-dnd-monsters-view-all.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // fills the page height so the table scrolls inside; 30rem floor for short screens
  host: { class: 'flex min-h-120 flex-1 flex-col gap-2' },
})
export class PageDndMonstersViewAllComponent {
  private readonly localStorage = inject(SharedLocalStorageService);

  protected readonly store = inject(DndMonstersStore);

  /** a row opens its page (the name cell is the link) */
  protected readonly rowLink = DndMonsterModels.Monsters.monsterRoute;
  protected readonly rowLinkLabel = DndCatalogModels.Catalog.catalogLinkLabel;
  protected columnDefs: Column[] = reconcileLayout(this.localStorage.get(LAYOUT_KEY), DEFAULT_COLUMN_DEFS);

  constructor() {
    pageMeta(() => ({ title: ['D&D Monsters'], description: 'A list of D&D monsters.' }));
  }

  onColumnDefsChange(columnDefs: Column[]): void {
    this.localStorage.set(LAYOUT_KEY, toSavedLayout(columnDefs));
  }

  onResetColumnDefsClicked(): void {
    this.columnDefs = [...DEFAULT_COLUMN_DEFS];
    this.localStorage.remove(LAYOUT_KEY);
  }
}
