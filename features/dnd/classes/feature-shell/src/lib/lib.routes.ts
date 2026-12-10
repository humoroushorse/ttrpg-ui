import { Route } from '@angular/router';
import { catalogViewRoutes } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndClassesShellComponent } from './classes-shell.component';
import { PageDndClassesViewComponent } from './pages/page-dnd-classes-view/page-dnd-classes-view.component';
import { classRouteResources } from '@ttrpg-ui/features/dnd/classes/data-access';
import { PageDndClassesViewAllComponent } from './pages/page-dnd-classes-view-all/page-dnd-classes-view-all.component';

/** Lazy-loaded by the app under /dnd/classes; an unknown path falls through to the app's not-found route */
export const dndClassesRoutes: Route[] = [
  {
    path: '',
    component: DndClassesShellComponent,
    children: [
      { path: '', component: PageDndClassesViewAllComponent },
      ...catalogViewRoutes('classes', PageDndClassesViewComponent, classRouteResources),
    ],
  },
];
