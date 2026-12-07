import { Component, computed, inject, input, ChangeDetectionStrategy } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatButtonModule } from '@angular/material/button';
import { MatListModule } from '@angular/material/list';
import { MatExpansionModule } from '@angular/material/expansion';
import { filter, map } from 'rxjs';
import { AuthService } from '@ttrpg-ui/features/auth/data-access';
import { SharedCoreService } from '@ttrpg-ui/shared/core/data-access';

export interface SharedSidenavRouterItem {
  viewValue: string;
  path?: string[];
  icon?: string;
  children?: SharedSidenavRouterItem[];
  requiresLogin?: boolean;
}

/** The URL's path segments, without its query or fragment */
function segmentsOf(url: string): string[] {
  return url.split(/[?#]/)[0].split('/').filter(Boolean);
}

/** How many segments of the URL the item's path covers; -1 when it isn't a prefix of it */
function matchLength(item: SharedSidenavRouterItem, url: string[]): number {
  const path = item.path ?? [];
  if (!path.length || path.length > url.length) return -1;
  return path.every((segment, i) => segment === url[i]) ? path.length : -1;
}

@Component({
  selector: 'lib-shared-sidenav-router-item',
  imports: [
    CommonModule,
    RouterModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatListModule,
    MatExpansionModule,
  ],
  templateUrl: './shared-sidenav-router-item.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './shared-sidenav-router-item.component.scss',
})
export class SharedSidenavRouterItemComponent {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly sharedCoreService = inject(SharedCoreService);
  isLoggedIn = computed(() => !!this.authService.getUserTokenDecoded()());
  public routerItem = input<SharedSidenavRouterItem>();
  /** Set by the group it's in: whether it's the group's best match for the URL. Alone, it matches by itself */
  public active = input<boolean | undefined>(undefined);
  public showChildren = false;

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => segmentsOf(this.router.url)),
    ),
    { initialValue: segmentsOf(this.router.url) },
  );

  /** A list page stays marked on its entries' pages; the longest path wins (Create Spell over View Spells) */
  protected readonly activeChild = computed(() => {
    let best: SharedSidenavRouterItem | null = null;
    let bestLength = 0;
    for (const child of this.routerItem()?.children ?? []) {
      const length = matchLength(child, this.url());
      if (length > bestLength) [best, bestLength] = [child, length];
    }
    return best;
  });

  protected readonly isActive = computed(() => {
    const item = this.routerItem();
    return this.active() ?? (item ? matchLength(item, this.url()) > 0 : false);
  });

  /** A group's header: one of its items (or a nested group's) is active */
  protected readonly isChildActive = computed(
    () => this.activeChild() !== null || this.nestedActive(this.routerItem()),
  );

  toggleSidenavIfModeOver() {
    this.sharedCoreService.toggleSidenavIfModeOver();
  }

  private nestedActive(item: SharedSidenavRouterItem | undefined): boolean {
    return (item?.children ?? []).some(
      (child) => (!child.path && this.nestedActive(child)) || (child.path && matchLength(child, this.url()) > 0),
    );
  }
}
