import { Route } from '@angular/router';
import { FeatureShellComponent } from './feature-shell.component';
import { PageDndSpellsViewAllComponent } from './pages/page-dnd-spells-view-all/page-dnd-spells-view-all.component';
import { PageDndSpellsViewComponent } from './pages/page-dnd-spells-view/page-dnd-spells-view.component';
import { catalogViewRoutes } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { spellRouteResources } from '@ttrpg-ui/features/dnd/spells/data-access';

export const dndSpellRoutes: Route[] = [
  {
    path: '',
    component: FeatureShellComponent,
    canActivate: [],
    children: [
      {
        path: 'spells',
        component: PageDndSpellsViewAllComponent,
      },
      ...catalogViewRoutes('spells', PageDndSpellsViewComponent, spellRouteResources, 'spells/'),
      // Defaults
      {
        path: '',
        redirectTo: 'spells',
        pathMatch: 'full',
      },
    ],
  },
];
