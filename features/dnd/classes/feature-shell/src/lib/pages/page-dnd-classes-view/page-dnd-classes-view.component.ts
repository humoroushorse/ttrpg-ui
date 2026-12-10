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
import { DndClassModels } from '@ttrpg-ui/features/dnd/classes/models';

type Class = DndClassModels.Classes.ClassSchema;

@Component({
  selector: 'lib-page-dnd-classes-view',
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
  templateUrl: './page-dnd-classes-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndClassesViewComponent {
  /** Route resource (`classRouteResources`): the class to show and its versions */
  readonly lookup = input.required<Resource<DndCatalogModels.Catalog.CatalogLookup<Class> | undefined>>();
  /** Route resource: what the URL might have meant, after a 404 */
  readonly suggestions = input.required<Resource<DndCatalogModels.Catalog.CatalogVersion[] | undefined>>();

  protected readonly page = catalogPage(this.lookup, this.suggestions);

  constructor() {
    pageMeta(() => {
      const dndClass = this.page.shown();
      // the 2014 and 2024 printings share a name, so the title says which
      return {
        title: [
          dndClass ? `${dndClass.name} (${dndClass.source.name_short} ${dndClass.dnd_version_year})` : 'Class',
          'D&D Classes',
        ],
        description: dndClass
          ? `${dndClass.name}, a D&D class from ${dndClass.source.name} (${dndClass.dnd_version_year}).`
          : 'View a D&D class.',
      };
    });
  }
}
