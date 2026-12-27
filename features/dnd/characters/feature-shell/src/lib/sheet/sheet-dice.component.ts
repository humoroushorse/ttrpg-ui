import { LiveAnnouncer } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { DndCharacterPlayApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { parseDice } from '@ttrpg-ui/features/dnd/sheet/ui';
import { DndSheetPanel } from './sheet-panel';
import { SharedPwaService } from '@ttrpg-ui/shared/pwa/data-access';
import { DndSheetRolls } from './sheet-rolls';

/**
 * The Rolls tab's dice: any dice, @DEX and the like from the character, rolled by the server as the table's dice.roll.
 * With no campaign the answer is the own log's entry, shown as the last roll; in a campaign the entry comes in on the
 * campaign's log. The dice stay for the next roll.
 */
@Component({
  selector: 'lib-dnd-sheet-dice',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './sheet-dice.component.html',
  styleUrl: './sheet-dice.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetDiceComponent {
  private readonly api = inject(DndCharacterPlayApiService);
  private readonly rolls = inject(DndSheetRolls);
  private readonly panel = inject(DndSheetPanel);
  private readonly notifications = inject(SharedNotificationService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly pwa = inject(SharedPwaService);

  protected readonly busy = signal(false);
  protected readonly dice = signal({ expression: '' });
  protected readonly diceForm = form(
    this.dice,
    (fields) => {
      validate(fields.expression, ({ value }) =>
        value().trim() ? (parseDice(value()).error ? { kind: 'dice' } : undefined) : { kind: 'required' },
      );
    },
    { submission: { action: async () => this.roll(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );
  /** what's wrong with the dice typed, said as the field's error */
  protected readonly problem = computed(() => {
    const expression = this.dice().expression;
    return expression.trim() ? (parseDice(expression).error ?? '') : 'Type some dice: 2d6+3';
  });

  private roll(): void {
    const target = this.rolls.target();
    if (!target?.mayRoll || this.busy()) return;
    const expression = this.dice().expression.trim();
    if (!this.pwa.online()) {
      this.rolls.rollDiceOffline(target.characterId, expression);
      return;
    }
    this.busy.set(true);
    const body = { type: 'dice.roll' as const, expression, character_id: target.characterId, command_id: newId() };
    this.api.command(target.characterId, body).subscribe({
      next: (result) => {
        this.busy.set(false);
        const entry = result.entry;
        if (entry) {
          this.rolls.lastRoll.set(entry);
          this.panel.showRoll();
          this.announcer.announce(`${expression}: ${entry.payload.total ?? ''}`, 'polite');
        } else {
          this.announcer.announce(`${expression} rolled: the result is in the campaign's log`, 'polite');
        }
      },
      error: (error: unknown) => {
        this.busy.set(false);
        const why = getErrorMessage(error);
        this.notifications.open({ message: `The roll didn't go through: ${why}`, state: 'error' }).subscribe();
      },
    });
  }
}
