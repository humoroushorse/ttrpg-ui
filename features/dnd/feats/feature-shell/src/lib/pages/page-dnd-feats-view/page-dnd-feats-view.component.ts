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
import { DndFeatModels } from '@ttrpg-ui/features/dnd/feats/models';

type Feat = DndFeatModels.Feats.FeatSchema;

@Component({
  selector: 'lib-page-dnd-feats-view',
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
  templateUrl: './page-dnd-feats-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndFeatsViewComponent {
  /** Route resource (`featRouteResources`): the feat to show and its versions */
  readonly lookup = input.required<Resource<DndCatalogModels.Catalog.CatalogLookup<Feat> | undefined>>();
  /** Route resource: what the URL might have meant, after a 404 */
  readonly suggestions = input.required<Resource<DndCatalogModels.Catalog.CatalogVersion[] | undefined>>();

  protected readonly page = catalogPage(this.lookup, this.suggestions);

  constructor() {
    pageMeta(() => {
      const feat = this.page.shown();
      // the 2014 and 2024 printings share a name, so the title says which
      return {
        title: [feat ? `${feat.name} (${feat.source.name_short} ${feat.dnd_version_year})` : 'Feat', 'D&D Feats'],
        description: feat
          ? `${feat.name}, a D&D feat from ${feat.source.name} (${feat.dnd_version_year}).`
          : 'View a D&D feat.',
      };
    });
  }
}
