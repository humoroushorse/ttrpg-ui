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
  /** feet moved this turn, and (DMs) feet added to its speed */
  moved: number | null;
  extra: number | null;
}

/**
 * For a token in initiative: its initiative; this turn's action, bonus action, reaction and movement; Stand up when
 * it's prone; Undo of the viewer's last move; End turn
 */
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
  readonly standUp = output<void>();
  readonly undoMove = output<void>();

  protected readonly isMarker = computed(() => this.token().data.kind === 'marker');
  protected readonly itsTurn = computed(() => {
    const encounter = this.encounter();
    const id = this.combatant()?.id;
    return encounter.round > 0 && id !== undefined && id === encounter.turn_combatant_id;
  });

  protected readonly prone = computed(
    () => this.token().data.health?.effects.some((e) => e.condition === 'prone') ?? false,
  );
  /** "15 of 30 ft moved"; with a Dash, "15 of 60 ft moved" */
  protected readonly movement = computed(() => {
    const fighter = this.combatant();
    if (!fighter) return '';
    const moved = fighter.movement_used ?? 0;
    if (fighter.speed === undefined) return `${moved} ft moved`;
    return `${moved} of ${fighter.speed + (fighter.movement_extra ?? 0)} ft moved`;
  });
  protected readonly numbers = linkedSignal<Numbers>(() => ({
    initiative: this.combatant()?.initiative ?? null,
    bonus: this.combatant()?.initiative_bonus ?? 0,
    moved: this.combatant()?.movement_used ?? 0,
    extra: this.combatant()?.movement_extra ?? 0,
  }));
  protected readonly numbersForm = form(this.numbers, (numbers) => {
    SharedFormRules.wholeNumber(numbers.initiative, { min: -100, max: 100 });
    SharedFormRules.wholeNumber(numbers.bonus, { min: -50, max: 50 });
    SharedFormRules.wholeNumber(numbers.moved, { min: 0, max: 10000 });
    SharedFormRules.wholeNumber(numbers.extra, { min: 0, max: 10000 });
  });

  protected onNumber(key: keyof Numbers): void {
    const combatant = this.combatant();
    const field = this.numbersForm[key]();
    field.markAsTouched();
    if (!combatant || !field.valid()) return;
    const value = field.value();
    const changes: Record<keyof Numbers, DndVttModels.Vtt.DndCombatantChange> = {
      initiative: { initiative: value },
      bonus: { initiative_bonus: value ?? 0 },
      moved: { movement_used: value ?? 0 },
      extra: { movement_extra: value ?? 0 },
    };
    this.combatantChange.emit({ combatantId: combatant.id, change: changes[key] });
  }

  protected toggleUsed(combatant: DndVttModels.Vtt.VttCombatantSchema, key: 'action_used' | 'bonus_action_used'): void {
    this.combatantChange.emit({ combatantId: combatant.id, change: { [key]: !combatant[key] } });
  }

  protected toggleReaction(combatant: DndVttModels.Vtt.VttCombatantSchema): void {
    this.combatantChange.emit({ combatantId: combatant.id, change: { reaction_used: !combatant.reaction_used } });
  }
}
