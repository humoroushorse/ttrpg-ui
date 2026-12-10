import { ChangeDetectionStrategy, Component, input, Resource } from '@angular/core';
import { JsonPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { pageMeta } from '@ttrpg-ui/shared/core/util';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';
import { catalogPage } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndCatalogNotFoundComponent, DndCatalogVersionsComponent } from '@ttrpg-ui/features/dnd/catalog/ui';
import { DndItemModels } from '@ttrpg-ui/features/dnd/items/models';

type Item = DndItemModels.Items.ItemSchema;

@Component({
  selector: 'lib-page-dnd-items-view',
  imports: [
    DndCatalogNotFoundComponent,
    DndCatalogVersionsComponent,
    JsonPipe,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
  ],
  templateUrl: './page-dnd-items-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndItemsViewComponent {
  /** Route resource (`itemRouteResources`): the item to show and its versions */
  readonly lookup = input.required<Resource<DndCatalogModels.Catalog.CatalogLookup<Item> | undefined>>();
  /** Route resource: what the URL might have meant, after a 404 */
  readonly suggestions = input.required<Resource<DndCatalogModels.Catalog.CatalogVersion[] | undefined>>();

  protected readonly page = catalogPage(this.lookup, this.suggestions);

  constructor() {
    pageMeta(() => {
      const item = this.page.shown();
      // the 2014 and 2024 printings share a name, so the title says which
      return {
        title: [item ? `${item.name} (${item.source.name_short} ${item.dnd_version_year})` : 'Item', 'D&D Items'],
        description: item
          ? `${item.name}, a D&D item from ${item.source.name} (${item.dnd_version_year}).`
          : 'View a D&D item.',
      };
    });
  }
}
