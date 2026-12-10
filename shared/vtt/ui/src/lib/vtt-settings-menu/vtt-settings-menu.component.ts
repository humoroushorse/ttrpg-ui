import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  VTT_GRID_LINE_OPTIONS,
  VttBadgeGroup,
  VttBadgeMode,
  VttBadgeView,
  VttGridLinePx,
  VttProfileId,
} from '@ttrpg-ui/shared/vtt/models';

/** What each profile is for; the settings behind them are in VTT_PROFILES */
export const VTT_PROFILE_OPTIONS: readonly { id: VttProfileId; label: string }[] = [
  { id: 'desktop', label: 'Desktop' },
  { id: 'laptop', label: 'Laptop or tablet' },
  { id: 'phone', label: 'Phone' },
];

const LINE_LABELS: Record<VttGridLinePx, string> = { 1: 'Thin', 1.5: 'Normal', 2.5: 'Thick' };
const BADGE_MODES: readonly { id: VttBadgeMode; label: string }[] = [
  { id: 'all', label: 'On every token' },
  { id: 'selected', label: 'On the selected token' },
];

/**
 * The viewer's table settings (docs/vtt/performance.md for the profiles): a gear and its menu. Token
 * badges (the game's HUD) show on every token or the selected one, and each of the game's groups can be
 * hidden
 */
@Component({
  selector: 'lib-vtt-settings-menu',
  imports: [MatButtonModule, MatDividerModule, MatIconModule, MatMenuModule, MatTooltipModule],
  templateUrl: './vtt-settings-menu.component.html',
  styleUrl: './vtt-settings-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VttSettingsMenuComponent {
  readonly profile = input.required<VttProfileId>();
  readonly gridLinePx = input.required<VttGridLinePx>();
  readonly badges = input<VttBadgeView>({ mode: 'all', hiddenGroups: [], tokens: {} });
  /** the game's badge groups (VttSystem.badgeGroups); none: the badge settings aren't shown */
  readonly badgeGroups = input<readonly VttBadgeGroup[]>([]);
  /** a learning note: moves say why they may pass a creature */
  readonly explainPassage = input(true);
  readonly explainPassageChange = output<boolean>();
  readonly profileChange = output<VttProfileId>();
  readonly gridLinePxChange = output<VttGridLinePx>();
  readonly badgeModeChange = output<VttBadgeMode>();
  readonly badgeGroupChange = output<{ group: string; shown: boolean }>();
  readonly resetPanels = output<void>();

  protected readonly profiles = VTT_PROFILE_OPTIONS;
  protected readonly lines = VTT_GRID_LINE_OPTIONS.map((px) => ({ px, label: LINE_LABELS[px] }));
  protected readonly badgeModes = BADGE_MODES;
}
