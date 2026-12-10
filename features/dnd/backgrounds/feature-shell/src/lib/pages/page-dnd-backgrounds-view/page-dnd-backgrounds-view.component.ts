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
import { DndBackgroundModels } from '@ttrpg-ui/features/dnd/backgrounds/models';

type Background = DndBackgroundModels.Backgrounds.BackgroundSchema;

@Component({
  selector: 'lib-page-dnd-backgrounds-view',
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
  templateUrl: './page-dnd-backgrounds-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndBackgroundsViewComponent {
  /** Route resource (`backgroundRouteResources`): the background to show and its versions */
  readonly lookup = input.required<Resource<DndCatalogModels.Catalog.CatalogLookup<Background> | undefined>>();
  /** Route resource: what the URL might have meant, after a 404 */
  readonly suggestions = input.required<Resource<DndCatalogModels.Catalog.CatalogVersion[] | undefined>>();

  protected readonly page = catalogPage(this.lookup, this.suggestions);

  constructor() {
    pageMeta(() => {
      const background = this.page.shown();
      // the 2014 and 2024 printings share a name, so the title says which
      return {
        title: [
          background
            ? `${background.name} (${background.source.name_short} ${background.dnd_version_year})`
            : 'Background',
          'D&D Backgrounds',
        ],
        description: background
          ? `${background.name}, a D&D background from ${background.source.name} (${background.dnd_version_year}).`
          : 'View a D&D background.',
      };
    });
  }
}
