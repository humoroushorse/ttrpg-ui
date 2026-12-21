import { Route } from '@angular/router';
import { DndGlossaryShellComponent } from './glossary-shell.component';
import { PageDndGlossaryViewComponent } from './pages/page-dnd-glossary-view/page-dnd-glossary-view.component';
import { catalogViewRoutes } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { glossaryRouteResources } from '@ttrpg-ui/features/dnd/glossary/data-access';
import { PageDndGlossaryViewAllComponent } from './pages/page-dnd-glossary-view-all/page-dnd-glossary-view-all.component';

/**
 * Lazy-loaded by the app under /dnd/glossary; an unknown path falls through to the app's
 * not-found route.
 */
export const dndGlossaryRoutes: Route[] = [
  {
    path: '',
    component: DndGlossaryShellComponent,
    children: [
      { path: '', component: PageDndGlossaryViewAllComponent },
      ...catalogViewRoutes('glossary', PageDndGlossaryViewComponent, glossaryRouteResources),
    ],
  },
];
