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
import { DndSubclassModels } from '@ttrpg-ui/features/dnd/subclasses/models';

type Subclass = DndSubclassModels.Subclasses.SubclassSchema;

@Component({
  selector: 'lib-page-dnd-subclasses-view',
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
  templateUrl: './page-dnd-subclasses-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndSubclassesViewComponent {
  /** Route resource (`subclassRouteResources`): the subclass to show and its versions */
  readonly lookup = input.required<Resource<DndCatalogModels.Catalog.CatalogLookup<Subclass> | undefined>>();
  /** Route resource: what the URL might have meant, after a 404 */
  readonly suggestions = input.required<Resource<DndCatalogModels.Catalog.CatalogVersion[] | undefined>>();

  protected readonly page = catalogPage(this.lookup, this.suggestions);

  constructor() {
    pageMeta(() => {
      const subclass = this.page.shown();
      // the 2014 and 2024 printings share a name, so the title says which
      return {
        title: [
          subclass ? `${subclass.name} (${subclass.source.name_short} ${subclass.dnd_version_year})` : 'Subclass',
          'D&D Subclasses',
        ],
        description: subclass
          ? `${subclass.name}, a D&D subclass from ${subclass.source.name} (${subclass.dnd_version_year}).`
          : 'View a D&D subclass.',
      };
    });
  }
}
