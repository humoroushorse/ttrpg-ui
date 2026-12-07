import { Route } from '@angular/router';
import { AuthGuards } from '@ttrpg-ui/features/auth/util';
import { provideDndVtt } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttShellComponent } from './vtt-shell.component';
import { PageDndVttTableComponent } from './pages/page-dnd-vtt-table/page-dnd-vtt-table.component';

/**
 * The table, lazy-loaded by the app under /dnd/vtt. Every page needs a login. The table's route gives
 * the core its D&D rules and transport (provideDndVtt), and fills the tab (data.fullPage).
 */
export const dndVttRoutes: Route[] = [
  {
    path: '',
    component: DndVttShellComponent,
    canActivate: [AuthGuards.authGuard],
    children: [
      {
        path: ':campaignId',
        component: PageDndVttTableComponent,
        providers: provideDndVtt(),
        data: { fullPage: true },
      },
    ],
  },
];
