import { Component, computed, inject, ChangeDetectionStrategy } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterModule } from '@angular/router';
import { filter, map } from 'rxjs';
import { SharedThemeService } from '@ttrpg-ui/shared/theme/data-access';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltip } from '@angular/material/tooltip';
import { SharedCoreService } from '@ttrpg-ui/shared/core/data-access';
import { AuthService } from '@ttrpg-ui/features/auth/data-access';
import { MatSidenavModule } from '@angular/material/sidenav';
import { SharedSidenavNavComponent } from '@ttrpg-ui/shared/sidenav/ui';
// type only, on its own line: a value import beside it would keep the deferred component in the start-up bundle
import type { SharedSidenavRouterItem } from '@ttrpg-ui/shared/sidenav/ui';
import { AppAccountMenuComponent } from './account-menu/app-account-menu.component';
import { SharedPwaService } from '@ttrpg-ui/shared/pwa/data-access';
import { SharedOfflineBannerComponent } from '@ttrpg-ui/shared/pwa/ui';
@Component({
  imports: [
    SharedOfflineBannerComponent,
    RouterModule,
    // the next three are used only in @defer blocks, so they load after start-up
    SharedSidenavNavComponent,
    AppAccountMenuComponent,
    MatTooltip,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatSidenavModule,
  ],
  selector: 'app-root',
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './app.component.scss',
})
export class AppComponent {
  public readonly sharedThemeService = inject(SharedThemeService);
  /** the offline banner's */
  protected readonly pwa = inject(SharedPwaService);

  private readonly sharedCoreService = inject(SharedCoreService);

  private readonly authService = inject(AuthService);

  public appTitle = this.sharedCoreService.appTitle;

  public toolbarHeight = this.sharedCoreService.getToolbarHeight();

  public sidenavOpened$ = this.sharedCoreService.getSidenavOpened();

  sidenavMode = this.sharedCoreService.sidenavMode;

  public toggleSidenav(opened?: boolean) {
    this.sharedCoreService.toggleSidenav(opened);
  }

  public userTokenDecoded = this.authService.getUserTokenDecoded();

  readonly loginRoute = this.authService.authGuardAuthAppLoginRoute;

  private readonly router = inject(Router);
  /** A route with `data: { fullPage: true }` (the table) fills the tab: no toolbar, no sidenav */
  public readonly fullPage = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => isFullPage(this.router.routerState.snapshot.root)),
    ),
    { initialValue: false },
  );
  public sidnavHeight = computed<string>(() => {
    return this.fullPage() ? '100dvh' : `calc(100dvh - ${this.toolbarHeight()}px)`;
  });

  filterRoutes(routes: SharedSidenavRouterItem[]): SharedSidenavRouterItem[] {
    return routes.reduce<SharedSidenavRouterItem[]>((acc, route) => {
      let filteredChildren: SharedSidenavRouterItem[] = [];
      if (route.children) {
        filteredChildren = this.filterRoutes(route.children);
      }
      if (!route.requiresLogin || filteredChildren.length > 0) {
        acc.push({
          ...route,
          children: filteredChildren || undefined,
        });
      }
      return acc;
    }, []);
  }

  readonly defaultRoutes = [
    {
      viewValue: 'Dungeons & Dragons',
      children: [
        {
          viewValue: 'Create Spell',
          path: ['dnd', 'spells', 'create'],
          icon: 'add',
          requiresLogin: true,
        },
        { viewValue: 'View Spells', path: ['dnd', 'spells'] },
        { viewValue: 'View Classes', path: ['dnd', 'classes'] },
        { viewValue: 'View Subclasses', path: ['dnd', 'subclasses'] },
        { viewValue: 'View Species', path: ['dnd', 'species'] },
        { viewValue: 'View Backgrounds', path: ['dnd', 'backgrounds'] },
        { viewValue: 'View Feats', path: ['dnd', 'feats'] },
        { viewValue: 'View Items', path: ['dnd', 'items'] },
        { viewValue: 'Create Character', path: ['dnd', 'characters', 'create'], icon: 'add', requiresLogin: true },
        { viewValue: 'View Characters', path: ['dnd', 'characters'], requiresLogin: true },
        { viewValue: 'Create Campaign', path: ['dnd', 'campaigns', 'create'], icon: 'add', requiresLogin: true },
        { viewValue: 'View Campaigns', path: ['dnd', 'campaigns'], requiresLogin: true },
        { viewValue: 'View Monsters', path: ['dnd', 'monsters'] },
        { viewValue: 'View Conditions', path: ['dnd', 'conditions'] },
        { viewValue: 'View Glossary', path: ['dnd', 'glossary'] },
      ],
    },
    {
      viewValue: 'User',
      children: [{ viewValue: 'User Settings', path: ['user', 'settings'], requiresLogin: true }],
    },
  ];

  public routes = computed<SharedSidenavRouterItem[]>(() => {
    return this.userTokenDecoded() === null ? this.filterRoutes(this.defaultRoutes) : this.defaultRoutes;
  });
}

/** Whether any route on the active branch asks to fill the tab */
function isFullPage(route: ActivatedRouteSnapshot): boolean {
  for (let r: ActivatedRouteSnapshot | null = route; r; r = r.firstChild) {
    if (r.data['fullPage'] === true) return true;
  }
  return false;
}
