import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { DndCampaignLogFeed } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCampaignRollCardComponent } from '@ttrpg-ui/features/dnd/campaigns/ui';
import { DndSheetDiceComponent } from './sheet-dice.component';
import { DndSheetNextRollComponent } from './sheet-next-roll.component';
import { DndSheetPanel } from './sheet-panel';
import { DndSheetRollSituationComponent } from './sheet-roll-situation.component';
import { DndSheetRolls } from './sheet-rolls';
/**
 * The side panel's Rolls tab: the last roll made from the sheet, a line of dice, the next roll's mode, what's
 * affecting the rolls, and whether a roll opens the panel here
 */
@Component({
  selector: 'lib-dnd-sheet-rolls-tab',
  imports: [
    DndCampaignRollCardComponent,
    DndSheetDiceComponent,
    DndSheetNextRollComponent,
    DndSheetRollSituationComponent,
    MatSlideToggleModule,
  ],
  templateUrl: './sheet-rolls-tab.component.html',
  styleUrl: './sheet-rolls-tab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetRollsTabComponent {
  protected readonly rolls = inject(DndSheetRolls);
  protected readonly panel = inject(DndSheetPanel);
  /** the side panel's: who the viewer is, for an attack card's Roll damage */
  protected readonly feed = inject(DndCampaignLogFeed);
}
