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
import { DndSpeciesModels } from '@ttrpg-ui/features/dnd/species/models';

type Species = DndSpeciesModels.Species.SpeciesSchema;

@Component({
  selector: 'lib-page-dnd-species-view',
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
  templateUrl: './page-dnd-species-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndSpeciesViewComponent {
  /** Route resource (`speciesRouteResources`): the species to show and its versions */
  readonly lookup = input.required<Resource<DndCatalogModels.Catalog.CatalogLookup<Species> | undefined>>();
  /** Route resource: what the URL might have meant, after a 404 */
  readonly suggestions = input.required<Resource<DndCatalogModels.Catalog.CatalogVersion[] | undefined>>();

  protected readonly page = catalogPage(this.lookup, this.suggestions);

  constructor() {
    pageMeta(() => {
      const species = this.page.shown();
      // the 2014 and 2024 printings share a name, so the title says which
      return {
        title: [
          species ? `${species.name} (${species.source.name_short} ${species.dnd_version_year})` : 'Species',
          'D&D Species',
        ],
        description: species
          ? `${species.name}, a D&D species from ${species.source.name} (${species.dnd_version_year}).`
          : 'View a D&D species.',
      };
    });
  }
}
