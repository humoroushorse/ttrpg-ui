import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndSheetRolls } from './sheet-rolls';

/**
 * "Next roll: Normal / Advantage / Disadvantage", for the next d20 the sheet rolls (back to Normal after it); who rolls
 * the dice (the character's own with no campaign, else the campaign's, shown); and Show modifiers instead of rolling,
 * for a table without the app's dice
 */
@Component({
  selector: 'lib-dnd-sheet-next-roll',
  imports: [MatButtonToggleModule, MatSlideToggleModule],
  templateUrl: './sheet-next-roll.component.html',
  styleUrl: './sheet-next-roll.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetNextRollComponent {
  protected readonly rolls = inject(DndSheetRolls);

  protected set(value: DndCampaignModels.Log.RollMode): void {
    this.rolls.choices.nextRoll.set(value);
  }
}
