import { Route } from '@angular/router';
import { catalogViewRoutes } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndBackgroundsShellComponent } from './backgrounds-shell.component';
import { PageDndBackgroundsViewComponent } from './pages/page-dnd-backgrounds-view/page-dnd-backgrounds-view.component';
import { backgroundRouteResources } from '@ttrpg-ui/features/dnd/backgrounds/data-access';
import { PageDndBackgroundsViewAllComponent } from './pages/page-dnd-backgrounds-view-all/page-dnd-backgrounds-view-all.component';

/** Lazy-loaded by the app under /dnd/backgrounds; an unknown path falls through to the app's not-found route */
export const dndBackgroundsRoutes: Route[] = [
  {
    path: '',
    component: DndBackgroundsShellComponent,
    children: [
      { path: '', component: PageDndBackgroundsViewAllComponent },
      ...catalogViewRoutes('backgrounds', PageDndBackgroundsViewComponent, backgroundRouteResources),
    ],
  },
];
