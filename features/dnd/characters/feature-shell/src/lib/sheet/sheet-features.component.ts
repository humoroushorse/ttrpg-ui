import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatChipsModule } from '@angular/material/chips';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndModifiersComponent } from '../modifiers/modifiers.component';
import { SheetView } from './sheet-view';

/** The sheet's Features tab: features by level, the class table at this level, and its boons and banes */
@Component({
  selector: 'lib-dnd-sheet-features',
  imports: [DndModifiersComponent, MatChipsModule],
  templateUrl: './sheet-features.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetFeaturesComponent {
  readonly character = input.required<DndCharacterModels.Characters.CharacterDetail>();
  readonly view = input.required<SheetView>();

  /** a boon or bane changed: the page reads the sheet again */
  readonly changed = output<void>();
}
