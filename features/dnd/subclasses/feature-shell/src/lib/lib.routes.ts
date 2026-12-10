import { Route } from '@angular/router';
import { catalogViewRoutes } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndSubclassesShellComponent } from './subclasses-shell.component';
import { PageDndSubclassesViewComponent } from './pages/page-dnd-subclasses-view/page-dnd-subclasses-view.component';
import { subclassRouteResources } from '@ttrpg-ui/features/dnd/subclasses/data-access';
import { PageDndSubclassesViewAllComponent } from './pages/page-dnd-subclasses-view-all/page-dnd-subclasses-view-all.component';

/** Lazy-loaded by the app under /dnd/subclasses; an unknown path falls through to the app's not-found route */
export const dndSubclassesRoutes: Route[] = [
  {
    path: '',
    component: DndSubclassesShellComponent,
    children: [
      { path: '', component: PageDndSubclassesViewAllComponent },
      ...catalogViewRoutes('subclasses', PageDndSubclassesViewComponent, subclassRouteResources),
    ],
  },
];
