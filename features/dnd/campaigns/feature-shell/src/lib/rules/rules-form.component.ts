import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { form, FormField, required } from '@angular/forms/signals';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { SharedFormRules } from '@ttrpg-ui/shared/forms/util';
import { TitleWordsPipe } from '@ttrpg-ui/shared/util';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { ABILITY_METHODS, ENCUMBRANCE, HP_METHODS, OPTIONAL_RULES, OTHER_EDITION_LABELS } from './rules-text';

type Rules = DndCharacterModels.Rules.Rules;
type OptionalRules = DndCharacterModels.Rules.OptionalRules;

/** the rule set's numbers as typed; empty is null */
interface Numbers {
  pointBuyBudget: number | null;
  rolledSetsKept: number | null;
}

const toggled = <T>(list: T[], value: T, on: boolean): T[] =>
  on ? [...new Set([...list, value])] : list.filter((v) => v !== value);

/**
 * A campaign's rule set: editions, Unearthed Arcana and playtest, ability score and HP methods, and
 * the optional rules. Controlled: it shows `rules` and emits each change as a whole new rule set; a
 * number is emitted only when it's valid. Sources and per-category edition overrides aren't here yet;
 * a save keeps them as they are.
 */
@Component({
  selector: 'lib-dnd-campaign-rules-form',
  imports: [
    FormField,
    TitleWordsPipe,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
  ],
  templateUrl: './rules-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCampaignRulesFormComponent {
  readonly rules = input.required<Rules>();

  readonly rulesChange = output<Rules>();

  protected readonly abilityMethods = ABILITY_METHODS;

  protected readonly hpMethods = HP_METHODS;

  protected readonly otherEdition = Object.entries(OTHER_EDITION_LABELS);

  protected readonly optionalRules = OPTIONAL_RULES;

  protected readonly encumbrance = ENCUMBRANCE;

  /** only the numbers, so a change elsewhere in the rules leaves a wrong entry on screen with its error */
  private readonly ruleNumbers = computed<Numbers>(
    () => ({ pointBuyBudget: this.rules().point_buy_budget, rolledSetsKept: this.rules().rolled_sets_kept }),
    { equal: (a, b) => a.pointBuyBudget === b.pointBuyBudget && a.rolledSetsKept === b.rolledSetsKept },
  );

  protected readonly numbers = linkedSignal<Numbers>(() => ({ ...this.ruleNumbers() }));

  protected readonly numbersForm = form(this.numbers, (numbers) => {
    required(numbers.pointBuyBudget);
    SharedFormRules.wholeNumber(numbers.pointBuyBudget, { min: 0, max: 200 });
    required(numbers.rolledSetsKept);
    SharedFormRules.wholeNumber(numbers.rolledSetsKept, { min: 1, max: 100 });
  });

  set<K extends keyof Rules>(key: K, value: Rules[K]): void {
    this.rulesChange.emit({ ...this.rules(), [key]: value });
  }

  setOptional<K extends keyof OptionalRules>(key: K, value: OptionalRules[K]): void {
    this.set('optional_rules', { ...this.rules().optional_rules, [key]: value });
  }

  onOtherEdition(mode: DndCharacterModels.Rules.OtherEditionMode): void {
    this.set('other_edition', { ...this.rules().other_edition, default: mode });
  }

  /** an unchecked default moves to the first method left */
  onAbilityMethod(method: DndCharacterModels.Characters.AbilityMethod, on: boolean): void {
    const rules = this.rules();
    const methods = toggled(rules.ability_score_methods, method, on);
    const fallback = methods.includes(rules.ability_score_default) ? rules.ability_score_default : methods[0];
    this.rulesChange.emit({ ...rules, ability_score_methods: methods, ability_score_default: fallback });
  }

  /** an unchecked default moves to the first method left */
  onHpMethod(method: DndCharacterModels.Characters.HpMethod, on: boolean): void {
    const rules = this.rules();
    const methods = toggled(rules.hp_methods, method, on);
    this.rulesChange.emit({
      ...rules,
      hp_methods: methods,
      hp_default: methods.includes(rules.hp_default) ? rules.hp_default : methods[0],
    });
  }

  /** emitted once the field is left or Enter is pressed, and only when it's valid */
  protected onNumber(key: keyof Numbers): void {
    const field = this.numbersForm[key]();
    field.markAsTouched();
    const value = field.value();
    if (!field.valid() || value === null) return;
    this.set(key === 'pointBuyBudget' ? 'point_buy_budget' : 'rolled_sets_kept', value);
  }
}
