import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndSheetEffectsComponent, openAddEffectDialog } from '@ttrpg-ui/features/dnd/play/ui';
import { DndSheetPlay } from './sheet-play';

/**
 * The sheet's conditions and effects, and its exhaustion, under its hit points, for whoever may read its card. Add is
 * the table's add-status dialog with the character as the only source; "Only the DMs" only for its campaign's DM
 */
@Component({
  selector: 'lib-dnd-sheet-effects-card',
  imports: [DndSheetEffectsComponent, MatCardModule],
  templateUrl: './sheet-effects-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetEffectsCardComponent {
  readonly character = input.required<DndCharacterModels.Characters.CharacterDetail>();
  protected readonly play = inject(DndSheetPlay);
  private readonly dialog = inject(MatDialog);

  protected openAdd(): void {
    const character = this.character();
    openAddEffectDialog(this.dialog, {
      casters: [{ id: character.id, name: character.name, concentratingOn: this.play.health()?.concentrating_on }],
      gm: !!this.play.target()?.dm,
      own: true,
      combatants: [],
      existing: this.play.health()?.effects ?? [],
    }).subscribe((fields) => {
      if (fields) this.play.addEffect(fields);
    });
  }
}
