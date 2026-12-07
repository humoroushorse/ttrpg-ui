import { ChangeDetectionStrategy, Component, effect, input, output, signal, untracked } from '@angular/core';
import { form, FormField, FormRoot, maxLength, pattern, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Cell, VTT_DRAG_TYPE, vttDragSizeType } from '@ttrpg-ui/shared/vtt/models';
import { VttPanelHandleDirective, VttPanelMoveComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Character = DndCampaignModels.Campaigns.CampaignCharacter;

interface NewSummon {
  name: string;
  controllerCharacterId: string | null;
  sizeCells: number;
}

/**
 * A player's own tokens, when the table lets them place them: their characters not on the scene yet
 * (drag onto the map, or Place), and summons or familiars for a character of theirs.
 */
@Component({
  selector: 'lib-dnd-vtt-player-tray',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatTooltipModule,
    VttPanelHandleDirective,
    VttPanelMoveComponent,
  ],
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
  /** a spot picked on the map (right-click "Summon here") */
  readonly summonAt = input<Cell | null>(null);
  readonly busy = input(false);

  readonly placeCharacter = output<string>();
  readonly summon = output<{ fields: DndVttModels.Vtt.DndSummonFields; at: Cell | null }>();
  readonly clearSummonAt = output<void>();
  readonly dismiss = output<void>();

  protected readonly sizes = DndVttModels.Vtt.DND_TOKEN_SIZES;
  protected readonly newSummon = signal<NewSummon>({ name: '', controllerCharacterId: null, sizeCells: 1 });
  protected readonly summonForm = form(
    this.newSummon,
    (summon) => {
      required(summon.name);
      // blank counts as missing
      pattern(summon.name, /\S/);
      maxLength(summon.name, 200);
      required(summon.controllerCharacterId);
    },
    { submission: { action: async () => this.placeSummon(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  constructor() {
    // the first of their characters until they pick another one that's still theirs
    effect(() => {
      const mine = this.mine();
      untracked(() => {
        const controller = this.newSummon().controllerCharacterId;
        if (mine.some((c) => c.id === controller)) return;
        const first = mine[0]?.id ?? null;
        if (first !== controller) this.summonForm.controllerCharacterId().value.set(first);
      });
    });
  }

  protected onDragStart(event: DragEvent, characterId: string): void {
    const data = event.dataTransfer;
    if (!data) return;
    const drag: DndVttModels.Vtt.DndTrayDrag = { kind: 'character', characterId };
    data.setData(VTT_DRAG_TYPE, JSON.stringify(drag));
    data.setData(vttDragSizeType(1), '');
    data.effectAllowed = 'copy';
  }

  private placeSummon(): void {
    const { name, controllerCharacterId, sizeCells } = this.newSummon();
    if (this.busy() || !controllerCharacterId) return;
    this.summon.emit({ fields: { name: name.trim(), controllerCharacterId, sizeCells }, at: this.summonAt() });
    // the fields stay for the next one; the spot picked on the map was for this one
    this.clearSummonAt.emit();
  }
}
