import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { isVttError } from '@ttrpg-ui/shared/vtt/models';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndSheetStatComponent } from '@ttrpg-ui/features/dnd/characters/ui';
import { DndVttTransport } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { SheetView } from './sheet-view';
import { DndSheetRollButtonComponent } from './sheet-roll-button.component';

/**
 * The top of the sheet, on every tab: ability scores, then armor class, hit points, initiative, proficiency, speeds,
 * size, senses and passives. In a campaign, its editors' Short rest and Long rest, which give back spell slots and
 * limited uses at the table; `rested` asks the page to read the sheet again
 */
@Component({
  selector: 'lib-dnd-sheet-stats',
  imports: [DndSheetRollButtonComponent, DndSheetStatComponent, MatButtonModule, MatCardModule],
  providers: [DndVttTransport],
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

  private readonly transport = inject(DndVttTransport);
  private readonly notifications = inject(SharedNotificationService);

  protected readonly resting = signal(false);

  /** rests are the table's: in a campaign, for its editors, at its current level */
  protected readonly canRest = computed(
    () => this.canEdit() && !!this.character().campaign_id && this.sheet().level === this.character().current_level,
  );

  protected rest(kind: DndVttModels.Spells.DndRest): void {
    const campaignId = this.character().campaign_id;
    if (!campaignId || this.resting()) return;
    this.resting.set(true);
    const body = { type: 'rest' as const, rest: kind, character_ids: [this.character().id], command_id: newId() };
    this.transport.command(campaignId, body).subscribe({
      next: () => {
        this.resting.set(false);
        const what = kind === 'short' ? 'Short rest taken' : 'Long rest taken';
        this.notifications.open({ message: `${what}: slots and uses given back`, state: 'success' }).subscribe();
        this.rested.emit();
      },
      error: (error: unknown) => {
        this.resting.set(false);
        const why = isVttError(error) && error.message ? error.message : 'Try again.';
        this.notifications.open({ message: `The rest didn't go through: ${why}`, state: 'error' }).subscribe();
      },
    });
  }
}
