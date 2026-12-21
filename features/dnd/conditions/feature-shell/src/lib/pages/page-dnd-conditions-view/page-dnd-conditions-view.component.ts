import { ChangeDetectionStrategy, Component, input, Resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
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
import { DndConditionModels } from '@ttrpg-ui/features/dnd/conditions/models';

type Condition = DndConditionModels.Conditions.ConditionSchema;

@Component({
  selector: 'lib-page-dnd-conditions-view',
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
  templateUrl: './page-dnd-conditions-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndConditionsViewComponent {
  /** Route resource (`conditionRouteResources`): the condition to show and its versions */
  readonly lookup = input.required<Resource<DndCatalogModels.Catalog.CatalogLookup<Condition> | undefined>>();
  /** Route resource: what the URL might have meant, after a 404 */
  readonly suggestions = input.required<Resource<DndCatalogModels.Catalog.CatalogVersion[] | undefined>>();

  protected readonly page = catalogPage(this.lookup, this.suggestions);

  constructor() {
    pageMeta(() => {
      const condition = this.page.shown();
      // the 2014 and 2024 printings share a name, so the title says which
      return {
        title: [
          condition ? `${condition.name} (${condition.source.name_short} ${condition.dnd_version_year})` : 'Condition',
          'D&D Conditions',
        ],
        description: condition
          ? `${condition.name}, a D&D condition from ${condition.source.name} (${condition.dnd_version_year}).`
          : 'View a D&D condition.',
      };
    });
  }
}
