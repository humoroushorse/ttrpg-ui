import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TitleCasePipe } from '@angular/common';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndCharacterDetailsComponent } from '../details/character-details.component';
import { DndCharacterSharingComponent } from '../sharing/character-sharing.component';
import { DndSheetPanels, SheetSection, sectionsIn } from './sheet-layout';
import { SheetView } from './sheet-view';

/**
 * The panels below the tabs, closed until opened (and then as left, per browser): Details, Sharing (for its owner
 * and editors), and Choices with the build's issues, whose header counts them
 */
@Component({
  selector: 'lib-dnd-sheet-below',
  imports: [
    DndCharacterDetailsComponent,
    DndCharacterSharingComponent,
    MatExpansionModule,
    MatIconModule,
    TitleCasePipe,
  ],
  templateUrl: './sheet-below.component.html',
  styleUrl: './sheet-below.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetBelowComponent {
  readonly character = input.required<DndCharacterModels.Characters.CharacterDetail>();
  readonly sheet = input.required<DndCharacterModels.Sheet.CharacterSheet>();
  readonly view = input.required<SheetView>();

  /** details changed: the page reads the sheet again */
  readonly changed = output<void>();
  /** an editor took themselves off */
  readonly left = output<void>();

  protected readonly panels = inject(DndSheetPanels);

  protected readonly sections = computed<SheetSection[]>(() => {
    const viewer = this.character().viewer;
    const sharing = !!(viewer?.can_manage || viewer?.editor);
    return sectionsIn('below').filter((s) => s.id !== 'sharing' || sharing);
  });

  /** "2 issues", "1 issue": warnings and errors, in words beside the icon */
  protected readonly issueCount = computed(() => {
    const n = this.view().issues.filter((i) => i.severity !== 'info').length;
    return n ? `${n} ${n === 1 ? 'issue' : 'issues'}` : '';
  });
}
