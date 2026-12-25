import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndSheetStatComponent } from '@ttrpg-ui/features/dnd/characters/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { SheetView } from './sheet-view';
import { DndSheetEffectsCardComponent } from './sheet-effects-card.component';
import { DndSheetHitPointsComponent } from './sheet-hit-points.component';
import { DndSheetPlay } from './sheet-play';
import { DndSheetRollButtonComponent } from './sheet-roll-button.component';

/**
 * The top of the sheet, on every tab: ability scores, then armor class, hit points (with their controls for its
 * editors), initiative, proficiency, speeds, size, senses and passives; under them its conditions and effects. Its
 * editors' Short rest and Long rest, which give back spell slots and limited uses (in a campaign through its table,
 * so an open table sees them); `rested` asks the page to read the sheet again
 */
@Component({
  selector: 'lib-dnd-sheet-stats',
  imports: [
    DndSheetEffectsCardComponent,
    DndSheetHitPointsComponent,
    DndSheetRollButtonComponent,
    DndSheetStatComponent,
    MatButtonModule,
    MatCardModule,
  ],
  templateUrl: './sheet-stats.component.html',
  styleUrl: './sheet-stats.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetStatsComponent {
  readonly character = input.required<DndCharacterModels.Characters.CharacterDetail>();
  readonly sheet = input.required<DndCharacterModels.Sheet.CharacterSheet>();
  readonly view = input.required<SheetView>();
  readonly canEdit = input(false);

  readonly rested = output<void>();

  private readonly play = inject(DndSheetPlay);
  private readonly notifications = inject(SharedNotificationService);

  protected readonly resting = signal(false);

  /** for its editors, at its current level, campaign or not */
  protected readonly canRest = computed(() => this.canEdit() && this.sheet().level === this.character().current_level);

  protected rest(kind: DndVttModels.Spells.DndRest): void {
    if (this.resting()) return;
    this.resting.set(true);
    const id = this.character().id;
    // the card and the strip's situation are read again after it
    this.play.command({ type: 'rest', rest: kind, character_ids: [id] }).subscribe({
      next: () => {
        this.resting.set(false);
        const what = kind === 'short' ? 'Short rest taken' : 'Long rest taken';
        this.notifications.open({ message: `${what}: slots and uses given back`, state: 'success' }).subscribe();
        this.rested.emit();
      },
      error: (error: unknown) => {
        this.resting.set(false);
        const why = getErrorMessage(error);
        this.notifications.open({ message: `The rest didn't go through: ${why}`, state: 'error' }).subscribe();
      },
    });
  }
}
