import { ChangeDetectionStrategy, Component, computed, input, Resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { pageMeta } from '@ttrpg-ui/shared/core/util';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';
import { catalogPage } from '@ttrpg-ui/features/dnd/catalog/data-access';
import {
  DndCatalogHtmlComponent,
  DndCatalogNotFoundComponent,
  DndCatalogVersionsComponent,
} from '@ttrpg-ui/features/dnd/catalog/ui';
import { DndMonsterModels } from '@ttrpg-ui/features/dnd/monsters/models';
import { DndMonsterStatBlockComponent } from '@ttrpg-ui/features/dnd/monsters/ui';

type Monster = DndMonsterModels.Monsters.MonsterSchema;

@Component({
  selector: 'lib-page-dnd-monsters-view',
  imports: [
    DndCatalogHtmlComponent,
    DndCatalogNotFoundComponent,
    DndCatalogVersionsComponent,
    DndMonsterStatBlockComponent,
    MatButtonModule,
    MatCardModule,
    MatDividerModule,
    MatIconModule,
    MatProgressBarModule,
    RouterLink,
  ],
  templateUrl: './page-dnd-monsters-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndMonstersViewComponent {
  /** Route resource (`monsterRouteResources`): the monster to show and its versions */
  readonly lookup = input.required<Resource<DndCatalogModels.Catalog.CatalogLookup<Monster> | undefined>>();
  /** Route resource: what the URL might have meant, after a 404 */
  readonly suggestions = input.required<Resource<DndCatalogModels.Catalog.CatalogVersion[] | undefined>>();

  protected readonly page = catalogPage(this.lookup, this.suggestions);

  /** "Monster Manual (2024), p. 142": the year tells the 2014 and 2024 books apart */
  protected readonly sourceLine = computed(() => {
    const monster = this.page.shown();
    if (!monster) return '';
    const page = monster.stat_block.source_page;
    return [
      `${monster.source.name} (${monster.dnd_version_year})`,
      page && `p. ${page}`,
      monster.is_homebrew && 'Homebrew',
    ]
      .filter(Boolean)
      .join(', ');
  });
  constructor() {
    pageMeta(() => {
      const monster = this.page.shown();
      // the 2014 and 2024 printings share a name, so the title says which
      return {
        title: [
          monster ? `${monster.name} (${monster.source.name_short} ${monster.dnd_version_year})` : 'Monster',
          'D&D Monsters',
        ],
        description: monster
          ? `${monster.name}, a D&D monster from ${monster.source.name} (${monster.dnd_version_year}).`
          : 'View a D&D monster.',
      };
    });
  }
}
