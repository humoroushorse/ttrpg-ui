import { Route } from '@angular/router';
import { DndConditionsShellComponent } from './conditions-shell.component';
import { PageDndConditionsViewComponent } from './pages/page-dnd-conditions-view/page-dnd-conditions-view.component';
import { catalogViewRoutes } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { conditionRouteResources } from '@ttrpg-ui/features/dnd/conditions/data-access';
import { PageDndConditionsViewAllComponent } from './pages/page-dnd-conditions-view-all/page-dnd-conditions-view-all.component';

/**
 * Lazy-loaded by the app under /dnd/conditions; an unknown path falls through to the app's
 * not-found route.
 */
export const dndConditionsRoutes: Route[] = [
  {
    path: '',
    component: DndConditionsShellComponent,
    children: [
      { path: '', component: PageDndConditionsViewAllComponent },
      ...catalogViewRoutes('conditions', PageDndConditionsViewComponent, conditionRouteResources),
    ],
  },
];
