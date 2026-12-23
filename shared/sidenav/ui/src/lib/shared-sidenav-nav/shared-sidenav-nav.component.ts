import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatNavList } from '@angular/material/list';
import {
  SharedSidenavRouterItem,
  SharedSidenavRouterItemComponent,
} from '../shared-sidenav-router-item/shared-sidenav-router-item.component';

/**
 * The app's navigation list. Its own component so an app can `@defer` it: Material's list and expansion panel
 * aren't needed for the first paint
 */
@Component({
  selector: 'lib-shared-sidenav-nav',
  imports: [MatNavList, SharedSidenavRouterItemComponent],
  template: `
    <mat-nav-list [attr.aria-label]="label()">
      @for (route of routes(); track route.viewValue) {
        <lib-shared-sidenav-router-item [routerItem]="route" />
      }
    </mat-nav-list>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharedSidenavNavComponent {
  readonly routes = input.required<SharedSidenavRouterItem[]>();
  readonly label = input('Main navigation');
}
