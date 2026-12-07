import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedFormRules } from '@ttrpg-ui/shared/forms/util';
import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

interface Numbers {
  initiative: number | null;
  bonus: number | null;
}

/** For a token in initiative: its initiative, its reaction, End turn */
@Component({
  selector: 'lib-dnd-vtt-frame-combat',
  imports: [
    FormField,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatTooltipModule,
  ],
  templateUrl: './dnd-vtt-frame-combat.component.html',
  styleUrl: './dnd-vtt-frame-combat.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttFrameCombatComponent {
  readonly token = input.required<VttToken<DndVttModels.Vtt.DndTokenData>>();
  readonly encounter = input.required<DndVttModels.Vtt.VttEncounterSchema>();
  readonly combatant = input<DndVttModels.Vtt.VttCombatantSchema | null>(null);
  readonly gm = input(false);
  readonly busy = input(false);
  readonly roll = output<{ combatantId: string; mode: DndVttModels.Vtt.DndRollMode }>();
  readonly combatantChange = output<{ combatantId: string; change: DndVttModels.Vtt.DndCombatantChange }>();
  readonly endTurn = output<void>();

  protected readonly isMarker = computed(() => this.token().data.kind === 'marker');
  protected readonly itsTurn = computed(() => {
    const encounter = this.encounter();
    const id = this.combatant()?.id;
    return encounter.round > 0 && id !== undefined && id === encounter.turn_combatant_id;
  });

  protected readonly numbers = linkedSignal<Numbers>(() => ({
    initiative: this.combatant()?.initiative ?? null,
    bonus: this.combatant()?.initiative_bonus ?? 0,
  }));
  protected readonly numbersForm = form(this.numbers, (numbers) => {
    SharedFormRules.wholeNumber(numbers.initiative, { min: -100, max: 100 });
    SharedFormRules.wholeNumber(numbers.bonus, { min: -50, max: 50 });
  });

  protected onNumber(key: keyof Numbers): void {
    const combatant = this.combatant();
    const field = this.numbersForm[key]();
    field.markAsTouched();
    if (!combatant || !field.valid()) return;
    const value = field.value();
    const change = key === 'initiative' ? { initiative: value } : { initiative_bonus: value ?? 0 };
    this.combatantChange.emit({ combatantId: combatant.id, change });
  }

  protected toggleReaction(combatant: DndVttModels.Vtt.VttCombatantSchema): void {
    this.combatantChange.emit({ combatantId: combatant.id, change: { reaction_used: !combatant.reaction_used } });
  }
}
