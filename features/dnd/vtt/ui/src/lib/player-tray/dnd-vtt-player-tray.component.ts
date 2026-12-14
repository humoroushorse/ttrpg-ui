import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { VTT_DRAG_TYPE, vttDragSizeType } from '@ttrpg-ui/shared/vtt/models';
import { VttPanelHandleDirective, VttPanelMoveComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Character = DndCampaignModels.Campaigns.CampaignCharacter;

/**
 * A player's own tokens, when the table lets them place them: their characters not on the scene yet
 * (drag onto the map, or Place), and summons or familiars for a character of theirs (the summon panel).
 */
@Component({
  selector: 'lib-dnd-vtt-player-tray',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, VttPanelHandleDirective, VttPanelMoveComponent],
  templateUrl: './dnd-vtt-player-tray.component.html',
  styleUrl: './dnd-vtt-player-tray.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttPlayerTrayComponent {
  /** their characters they may place on the scene now */
  readonly placeable = input<readonly Character[]>([]);
  /** all their characters in the campaign, to control a summon */
  readonly mine = input<readonly Character[]>([]);
  readonly canSummon = input(false);
  /** whether the scene has an arrival zone, where their characters must go */
  readonly hasZone = input(false);
  readonly busy = input(false);

  readonly placeCharacter = output<string>();
  /** the summon panel, for a creature of the catalog or a custom one */
  readonly summonCreature = output<void>();
  readonly dismiss = output<void>();

  protected onDragStart(event: DragEvent, characterId: string): void {
    const data = event.dataTransfer;
    if (!data) return;
    const drag: DndVttModels.Vtt.DndTrayDrag = { kind: 'character', characterId };
    data.setData(VTT_DRAG_TYPE, JSON.stringify(drag));
    data.setData(vttDragSizeType(1), '');
    data.effectAllowed = 'copy';
  }
}
