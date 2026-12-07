import { Route } from '@angular/router';
import { DndMonstersShellComponent } from './monsters-shell.component';
import { PageDndMonstersViewComponent } from './pages/page-dnd-monsters-view/page-dnd-monsters-view.component';
import { monsterRouteResources } from '@ttrpg-ui/features/dnd/monsters/data-access';
import { PageDndMonstersViewAllComponent } from './pages/page-dnd-monsters-view-all/page-dnd-monsters-view-all.component';

/**
 * Lazy-loaded by the app under /dnd/monsters; an unknown path falls through to the app's
 * not-found route.
 */
export const dndMonstersRoutes: Route[] = [
  {
    path: '',
    component: DndMonstersShellComponent,
    children: [
      { path: '', component: PageDndMonstersViewAllComponent },
      { path: ':source/:slug', component: PageDndMonstersViewComponent, resources: monsterRouteResources },
    ],
  },
];
