import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndRarityMarkComponent } from '../rarity/rarity-mark.component';

type Quest = DndCampaignModels.Inventory.QuestItem;

/**
 * The party's quest items, the stash's and those its characters carry, each with who holds it; "Someone in the party"
 * when a DM hides that. The DMs show or hide who holds each
 */
@Component({
  selector: 'lib-dnd-quest-items',
  imports: [DndRarityMarkComponent, MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './quest-items.component.html',
  styleUrl: './quest-items.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndQuestItemsComponent {
  readonly quests = input.required<Quest[]>();
  readonly dm = input(false);
  readonly busy = input(false);

  readonly holderHiddenChange = output<{ quest: Quest; hidden: boolean }>();

  protected holder(quest: Quest): string {
    if (quest.held_by === 'stash') return 'In the stash';
    if (quest.held_by === 'hidden') return 'Someone in the party';
    return quest.character_name ?? 'A character';
  }
}
