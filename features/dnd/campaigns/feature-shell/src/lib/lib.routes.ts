import { Route } from '@angular/router';
import { AuthGuards } from '@ttrpg-ui/features/auth/util';
import { DndCampaignsShellComponent } from './campaigns-shell.component';
import { campaignRouteResources } from '@ttrpg-ui/features/dnd/campaigns/data-access';

/**
 * The campaigns routes, lazy-loaded by the app under /dnd/campaigns. Pages go in `children`.
 * An unknown path falls through to the app's not-found route. Every page needs a login.
 * Each page loads when it's opened: the pages are large and used apart.
 */
export const dndCampaignsRoutes: Route[] = [
  {
    path: '',
    component: DndCampaignsShellComponent,
    canActivate: [AuthGuards.authGuard],
    children: [
      {
        path: 'join/:token',
        loadComponent: () =>
          import('./pages/page-dnd-campaigns-join/page-dnd-campaigns-join.component').then(
            (m) => m.PageDndCampaignsJoinComponent,
          ),
      },
      {
        path: '',
        loadComponent: () =>
          import('./pages/page-dnd-campaigns-view-all/page-dnd-campaigns-view-all.component').then(
            (m) => m.PageDndCampaignsViewAllComponent,
          ),
      },
      {
        path: 'create',
        loadComponent: () =>
          import('./pages/page-dnd-campaigns-create/page-dnd-campaigns-create.component').then(
            (m) => m.PageDndCampaignsCreateComponent,
          ),
      },
      {
        path: ':id/edit',
        loadComponent: () =>
          import('./pages/page-dnd-campaigns-edit/page-dnd-campaigns-edit.component').then(
            (m) => m.PageDndCampaignsEditComponent,
          ),
        resources: campaignRouteResources,
      },
      {
        path: ':id',
        loadComponent: () =>
          import('./pages/page-dnd-campaigns-view/page-dnd-campaigns-view.component').then(
            (m) => m.PageDndCampaignsViewComponent,
          ),
        resources: campaignRouteResources,
      },
    ],
  },
];
