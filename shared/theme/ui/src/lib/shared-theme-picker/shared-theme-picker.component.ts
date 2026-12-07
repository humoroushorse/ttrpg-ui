import { Component, inject, input, ChangeDetectionStrategy, ViewChild } from '@angular/core';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenu, MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedThemeService } from '@ttrpg-ui/shared/theme/data-access';
import { AppTheme } from '@ttrpg-ui/shared/theme/models';

@Component({
  selector: 'lib-shared-theme-picker',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  templateUrl: './shared-theme-picker.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharedThemePickerComponent {
  private readonly sharedThemeService = inject(SharedThemeService);

  selectedTheme$ = this.sharedThemeService.getActiveTheme();

  themes$ = this.sharedThemeService.getThemes();

  /** Inside another menu: no button of its own; that menu opens `menu` */
  public isMenuItem = input(false);

  @ViewChild(MatMenu, { static: true }) menu!: MatMenu;

  setTheme(theme: AppTheme) {
    this.sharedThemeService.setTheme(theme);
  }
}
