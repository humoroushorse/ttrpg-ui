import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { form, FormField, FormRoot, maxLength, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { VttPanelFrameComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { addDie, averageLine, parseDice, rollLine, singleD20, STANDARD_DICE } from '@ttrpg-ui/features/dnd/sheet/ui';
type Roll = DndCampaignModels.Log.CampaignLogEntry;
type Share = DndCampaignModels.Log.RollShare;
type Mode = DndVttModels.Vtt.DndRollMode;
/** each die's outline, in a 24 by 24 box, so the buttons look like the dice */
const DIE_SHAPES: Record<number, string> = {
  4: 'M12 3 22 20H2Z',
  6: 'M4 4h16v16H4Z',
  8: 'M12 2 21 12 12 22 3 12Z',
  10: 'M12 2 21 10 12 22 3 10Z',
  12: 'M12 2 21.5 9 18 20H6L2.5 9Z',
  20: 'M12 2 21 7v10l-9 5-9-5V7Z',
  100: 'M12 3a9 9 0 1 0 0.01 0Z',
};
const SHARES = DndCampaignModels.Log.ROLL_SHARES;
/**
 * The dice panel: dice outside the game's own rolls, for testing or boredom. The die buttons add to the dice, Custom
 * types them; Roll sends them (the server rolls) and keeps them for the next roll, unless Clear after rolling.
 * Average works them out here and goes nowhere. Each roll is a campaign log entry; the panel lists the last few the
 * viewer may see, and Open in log shows the rest. Who sees a roll is the viewer's own choice, the log's too.
 */
@Component({
  selector: 'lib-dnd-vtt-dice',
  imports: [
    VttPanelFrameComponent,
    FormField,
    FormRoot,
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatTooltipModule,
  ],
  templateUrl: './dnd-vtt-dice.component.html',
  styleUrl: './dnd-vtt-dice.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttDiceComponent {
  /** newest first */
  readonly rolls = input<readonly Roll[]>([]);
  readonly userId = input<string | null>(null);
  readonly share = input<Share>('everyone');
  readonly clearAfter = input(false);
  readonly busy = input(false);
  readonly rollDice = output<{ expression: string; mode: Mode; purpose: string }>();
  readonly shareChange = output<Share>();
  readonly clearAfterChange = output<boolean>();
  readonly dismiss = output<void>();
  readonly openLog = output<void>();
  protected readonly dice = STANDARD_DICE;
  protected readonly shares = SHARES;
  protected readonly shapes = DIE_SHAPES;
  protected readonly model = signal({ expression: '', purpose: '' });
  protected readonly diceForm = form(
    this.model,
    (fields) => {
      validate(fields.expression, ({ value }) =>
        value().trim() ? (parseDice(value()).error ? { kind: 'dice' } : undefined) : { kind: 'required' },
      );
      maxLength(fields.purpose, 100);
    },
    { submission: { action: async () => this.roll(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );
  protected readonly parsed = computed(() => parseDice(this.model().expression));
  /** what's wrong with the dice typed, said as the field's error */
  protected readonly problem = computed(() =>
    this.model().expression.trim() ? (this.parsed().error ?? '') : 'Add a die, or type some: 1d8 + 2',
  );
  protected readonly canAdvantage = computed(() => singleD20(this.parsed().terms));
  protected readonly mode = signal<Mode>('normal');
  protected readonly custom = signal(false);
  /** the dice Average was asked for; it shows while they're still the dice */
  private readonly averaged = signal<string | null>(null);
  protected readonly average = computed(() => {
    const terms = this.parsed().terms;
    return terms && this.averaged() === this.model().expression ? `Average: ${averageLine(terms)}` : null;
  });
  protected readonly lines = computed(() =>
    this.rolls().map((roll) => ({
      roll,
      total: roll.payload.total ?? 0,
      line: rollLine({ terms: roll.payload.terms ?? [], total: roll.payload.total ?? 0 }),
      mode: roll.payload.mode ?? 'normal',
      purpose: roll.payload.purpose || 'Manual roll',
      who: roll.user_id === this.userId() ? 'You' : roll.speaker,
      to: { self: 'Only them', self_dms: 'Them and the DMs' }[roll.audience as 'self' | 'self_dms'] ?? '',
    })),
  );
  protected addDie(sides: number): void {
    this.model.update((m) => ({ ...m, expression: addDie(m.expression, sides) }));
  }
  protected clear(): void {
    this.model.update((m) => ({ ...m, expression: '' }));
    this.diceForm().reset();
    this.mode.set('normal');
  }
  protected showAverage(): void {
    this.averaged.set(this.model().expression);
    if (!this.parsed().terms) this.diceForm.expression().markAsTouched();
  }
  private roll(): void {
    if (this.busy()) return;
    const terms = this.parsed().terms;
    if (!terms) return;
    this.rollDice.emit({
      expression: this.model().expression,
      mode: this.canAdvantage() ? this.mode() : 'normal',
      purpose: this.model().purpose,
    });
    if (this.clearAfter()) this.clear();
  }
}
