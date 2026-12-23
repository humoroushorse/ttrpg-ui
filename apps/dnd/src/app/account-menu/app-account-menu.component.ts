import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatTooltip } from '@angular/material/tooltip';
import { SharedThemePickerComponent } from '@ttrpg-ui/shared/theme/ui';
import { AuthService } from '@ttrpg-ui/features/auth/data-access';

/** The toolbar's account button and its menu; the app shell `@defer`s it, so menus aren't in the start-up bundle */
@Component({
  selector: 'app-account-menu',
  imports: [
    RouterLink,
    MatIconButton,
    MatIcon,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    MatTooltip,
    SharedThemePickerComponent,
  ],
  templateUrl: './app-account-menu.component.html',
  styleUrl: './app-account-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppAccountMenuComponent {
  private readonly authService = inject(AuthService);

  protected logout(): void {
    this.authService.postSessionLogout();
  }
}
