import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { UpperCasePipe } from '@angular/common';
import { MatExpansionModule } from '@angular/material/expansion';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndProficiencyMarkComponent, DndSheetStatComponent } from '@ttrpg-ui/features/dnd/characters/ui';
import { DndSheetPanels, sectionsIn } from './sheet-layout';
import { DndSheetRollButtonComponent } from './sheet-roll-button.component';
import { SheetView } from './sheet-view';

/**
 * The sheet's side column (beside the tabs on a wide sheet, above them on a narrow one): Saving Throws, Skills and
 * Proficiencies, each a panel that stays as it was left, per browser
 */
@Component({
  selector: 'lib-dnd-sheet-side',
  imports: [
    DndProficiencyMarkComponent,
    DndSheetRollButtonComponent,
    DndSheetStatComponent,
    MatExpansionModule,
    UpperCasePipe,
  ],
  templateUrl: './sheet-side.component.html',
  styleUrl: './sheet-side.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetSideComponent {
  readonly sheet = input.required<DndCharacterModels.Sheet.CharacterSheet>();
  readonly view = input.required<SheetView>();

  protected readonly panels = inject(DndSheetPanels);
  protected readonly sections = sectionsIn('side');

  protected readonly proficiencyLegend: { level: DndCharacterModels.Sheet.ProficiencyLevel; label: string }[] = [
    { level: 'none', label: 'not proficient' },
    { level: 'half', label: 'half proficiency' },
    { level: 'proficient', label: 'proficient' },
    { level: 'expertise', label: 'expertise' },
  ];
}
