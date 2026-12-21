import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { SharedThemePickerComponent } from '@ttrpg-ui/shared/theme/ui';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { VTT_SYSTEM } from '@ttrpg-ui/shared/vtt/models';
import { VttSettingsMenuComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttClockComponent, sceneTree } from '@ttrpg-ui/features/dnd/vtt/ui';
import { TableCurtain } from './table-curtain';
import { TablePlayerView } from './table-player-view';
import { TableSceneActions } from './table-scene-actions';

/**
 * The table's top bar, over the map: back to the campaign, the scene (DMs pick another), the connection, the player
 * view's and the curtain's banners; then the viewer's settings and theme, and the DMs' buttons (SRD only, Start a
 * fight, View as a player, Curtain, DM tools) or a player's Your tokens. The page owns what those open
 */
@Component({
  selector: 'lib-dnd-vtt-table-top-bar',
  imports: [
    DndVttClockComponent,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatSlideToggleModule,
    MatTooltipModule,
    RouterLink,
    SharedThemePickerComponent,
    VttSettingsMenuComponent,
  ],
  templateUrl: './table-top-bar.component.html',
  styleUrl: './table-top-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttTableTopBarComponent {
  readonly campaignLink = input.required<string[]>();
  /** a player has tokens, summons or spell areas to place */
  readonly hasTray = input(false);
  readonly gmOpen = model(false);
  readonly trayOpen = model(false);

  protected readonly store = inject(DndVttTableStore);
  protected readonly sceneActions = inject(TableSceneActions);
  protected readonly curtain = inject(TableCurtain);
  protected readonly playerView = inject(TablePlayerView);
  protected readonly settings = inject(VttSettingsService);

  protected readonly gm = computed(() => this.store.role() === 'gm');
  /** DMs: the scene picker on the scene's name, in the tree's order */
  protected readonly sceneRows = computed(() => (this.gm() ? sceneTree(this.store.scenes()) : []));
  /** what the settings menu lets the viewer show or hide on tokens */
  protected readonly badgeGroups = inject(VTT_SYSTEM).badgeGroups ?? [];
}
