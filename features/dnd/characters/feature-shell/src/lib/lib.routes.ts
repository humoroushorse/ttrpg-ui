import { Route } from '@angular/router';
import { AuthGuards } from '@ttrpg-ui/features/auth/util';
import { DndCharactersShellComponent } from './characters-shell.component';
import { characterRouteResources } from '@ttrpg-ui/features/dnd/characters/data-access';

/**
 * The characters routes, lazy-loaded by the app under /dnd/characters. Pages go in `children`.
 * An unknown path falls through to the app's not-found route. Every page needs a login.
 * Each page loads when it's opened: the pages are large and used apart.
 */
export const dndCharactersRoutes: Route[] = [
  {
    path: '',
    component: DndCharactersShellComponent,
    canActivate: [AuthGuards.authGuard],
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./pages/page-dnd-characters-view-all/page-dnd-characters-view-all.component').then(
            (m) => m.PageDndCharactersViewAllComponent,
          ),
      },
      {
        path: 'create',
        loadComponent: () =>
          import('./pages/page-dnd-characters-create/page-dnd-characters-create.component').then(
            (m) => m.PageDndCharactersCreateComponent,
          ),
      },
      {
        path: ':id',
        loadComponent: () =>
          import('./pages/page-dnd-characters-view/page-dnd-characters-view.component').then(
            (m) => m.PageDndCharactersViewComponent,
          ),
        resources: characterRouteResources,
      },
      {
        path: ':id/build',
        loadComponent: () =>
          import('./pages/page-dnd-characters-build/page-dnd-characters-build.component').then(
            (m) => m.PageDndCharactersBuildComponent,
          ),
      },
    ],
  },
];
