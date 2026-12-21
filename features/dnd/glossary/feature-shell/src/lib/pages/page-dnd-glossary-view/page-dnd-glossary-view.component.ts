import { ChangeDetectionStrategy, Component, input, Resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { pageMeta } from '@ttrpg-ui/shared/core/util';
import { titleWords } from '@ttrpg-ui/shared/util';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';
import { catalogPage } from '@ttrpg-ui/features/dnd/catalog/data-access';
import {
  DndCatalogHtmlComponent,
  DndCatalogNotFoundComponent,
  DndCatalogVersionsComponent,
} from '@ttrpg-ui/features/dnd/catalog/ui';
import { DndGlossaryModels } from '@ttrpg-ui/features/dnd/glossary/models';

type Glossary = DndGlossaryModels.Glossary.GlossarySchema;

@Component({
  selector: 'lib-page-dnd-glossary-view',
  imports: [
    DndCatalogHtmlComponent,
    DndCatalogNotFoundComponent,
    DndCatalogVersionsComponent,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatProgressBarModule,
  ],
  templateUrl: './page-dnd-glossary-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndGlossaryViewComponent {
  protected readonly categoryLabel = titleWords;
  /** Route resource (`glossaryRouteResources`): the glossary to show and its versions */
  readonly lookup = input.required<Resource<DndCatalogModels.Catalog.CatalogLookup<Glossary> | undefined>>();
  /** Route resource: what the URL might have meant, after a 404 */
  readonly suggestions = input.required<Resource<DndCatalogModels.Catalog.CatalogVersion[] | undefined>>();

  protected readonly page = catalogPage(this.lookup, this.suggestions);

  constructor() {
    pageMeta(() => {
      const glossary = this.page.shown();
      // the 2014 and 2024 printings share a name, so the title says which
      return {
        title: [
          glossary ? `${glossary.name} (${glossary.source.name_short} ${glossary.dnd_version_year})` : 'Glossary',
          'D&D Glossary',
        ],
        description: glossary
          ? `${glossary.name}, a D&D glossary from ${glossary.source.name} (${glossary.dnd_version_year}).`
          : 'View a D&D glossary.',
      };
    });
  }
}
