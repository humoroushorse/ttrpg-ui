import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { applyWhen, form, FormField, FormRoot, pattern, required, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Observable } from 'rxjs';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { SharedFormsSingleSelectComponent } from '@ttrpg-ui/shared/forms/ui';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndCharacterApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { CodeLabelPipe, codeLabel, signed } from '@ttrpg-ui/features/dnd/characters/ui';

type Character = DndCharacterModels.Characters.CharacterDetail;
type Modifier = DndCharacterModels.Characters.CharacterModifier;
type Op = DndCharacterModels.Characters.ModifierOp;

/** What an effect needs: a number on a target, a roll on a target, a damage type, or AC's base */
type EffectKind = 'number' | 'roll' | 'damage' | 'ac_base';

/** The effects the sheet applies, in words */
const EFFECTS: { op: Op; label: string; kind: EffectKind }[] = [
  { op: 'add', label: 'Add to', kind: 'number' },
  { op: 'set', label: 'Set', kind: 'number' },
  { op: 'min', label: 'At least', kind: 'number' },
  { op: 'base', label: 'Base AC (Mage Armor)', kind: 'ac_base' },
  { op: 'adv', label: 'Advantage on', kind: 'roll' },
  { op: 'disadv', label: 'Disadvantage on', kind: 'roll' },
  { op: 'resist', label: 'Resistance to', kind: 'damage' },
  { op: 'immune', label: 'Immunity to', kind: 'damage' },
  { op: 'vuln', label: 'Vulnerability to', kind: 'damage' },
];

const { MODIFIER_TARGETS } = DndCharacterModels.Sheet;
const TARGET_LABELS = new Map(MODIFIER_TARGETS.map((target) => [target.target, target.label]));

/** Rolls that take advantage: saves, skills, initiative, attacks */
const ROLL_TARGETS = MODIFIER_TARGETS.filter((target) =>
  /^(saving_throw|ability_check:|attack:|initiative$)/.test(target.target),
);

/** Resistances aren't on a number; the API still wants a target */
const DEFENSE_TARGET = 'defense';

/** A modifier in words: "+1 Armor Class", "Advantage on Stealth", "Resistance to Fire" */
const describe = (modifier: Modifier): string => {
  const target = TARGET_LABELS.get(modifier.target) ?? modifier.target;
  const amount = typeof modifier.value === 'number' ? modifier.value : null;
  switch (modifier.op) {
    case 'add':
      return amount === null ? `${target}: ${JSON.stringify(modifier.value)}` : `${signed(amount)} ${target}`;
    case 'set':
      return `${target} set to ${amount ?? JSON.stringify(modifier.value)}`;
    case 'min':
      return `${target} at least ${amount ?? JSON.stringify(modifier.value)}`;
    case 'base': {
      const base = (modifier.value ?? {}) as { value?: number; add_dex?: boolean };
      return amount !== null ? `Base AC ${amount}` : `Base AC ${base.value ?? '?'}${base.add_dex ? ' + Dex' : ''}`;
    }
    case 'adv':
      return `Advantage on ${target}`;
    case 'disadv':
      return `Disadvantage on ${target}`;
    case 'resist':
      return `Resistance to ${codeLabel(String(modifier.value))}`;
    case 'immune':
      return `Immunity to ${codeLabel(String(modifier.value))}`;
    case 'vuln':
      return `Vulnerability to ${codeLabel(String(modifier.value))}`;
    default:
      return `${modifier.op} ${target} ${JSON.stringify(modifier.value)}`;
  }
};

interface NewModifier {
  label: string;
  op: Op;
  target: string | null;
  amount: number | null;
  damage: string | null;
  addDex: boolean;
  fromLevel: number | null;
}

const effectKindOf = (op: Op): EffectKind => EFFECTS.find((effect) => effect.op === op)?.kind ?? 'number';

/**
 * Boons and banes: the DM's +1 AC, a curse, Mage Armor. Each can be switched off and on, or
 * removed; the form adds one (owner and editors; DMs give theirs from the campaign page). Each write
 * sends the version shown (If-Match); `changed` asks the page to reload.
 */
@Component({
  selector: 'lib-dnd-modifiers',
  imports: [
    CodeLabelPipe,
    FormField,
    FormsModule,
    FormRoot,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatTooltipModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatSlideToggleModule,
    SharedFormsSingleSelectComponent,
  ],
  templateUrl: './modifiers.component.html',
  styleUrl: './modifiers.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndModifiersComponent {
  private readonly api = inject(DndCharacterApiService);

  readonly character = input.required<Character>();

  readonly changed = output<void>();

  protected readonly effects = EFFECTS;

  protected readonly damageTypes = DndCharacterModels.Build.DAMAGE_TYPES;

  protected readonly describe = describe;

  protected readonly saving = signal(false);

  protected readonly error = signal<string | null>(null);

  /** The owner and editors (an API without `viewer` predates sharing: the caller owns it) */
  protected readonly canEdit = computed(() => this.character().viewer?.can_edit ?? true);

  /** A campaign DM's boon or bane is that campaign's DMs' to change; the rest are the player's */
  protected mayChange(modifier: Modifier): boolean {
    const character = this.character();
    return modifier.campaign_id
      ? !!character.viewer?.can_give && modifier.campaign_id === character.campaign_id
      : this.canEdit();
  }

  /** A campaign DM's boon or bane counts only while the character is in that campaign */
  protected outOfCampaign(modifier: Modifier): boolean {
    return !!modifier.campaign_id && modifier.campaign_id !== this.character().campaign_id;
  }

  // --- the add form ---

  protected readonly newModifier = signal<NewModifier>({
    label: '',
    op: 'add',
    target: null,
    amount: 1,
    damage: null,
    addDex: true,
    fromLevel: null,
  });
  protected readonly modifierForm = form(
    this.newModifier,
    (modifier) => {
      required(modifier.label);
      // blank counts as missing
      pattern(modifier.label, /\S/);
      applyWhen(
        modifier,
        ({ valueOf }) => {
          const kind = effectKindOf(valueOf(modifier.op));
          return kind === 'number' || kind === 'roll';
        },
        (fields) => required(fields.target),
      );
      applyWhen(
        modifier,
        ({ valueOf }) => effectKindOf(valueOf(modifier.op)) === 'damage',
        (fields) => {
          required(fields.damage);
        },
      );
      applyWhen(
        modifier,
        ({ valueOf }) => {
          const kind = effectKindOf(valueOf(modifier.op));
          return kind === 'number' || kind === 'ac_base';
        },
        (fields) => {
          required(fields.amount);
          validate(fields.amount, ({ value }) => {
            const amount = value();
            return amount === null || Number.isInteger(amount) ? undefined : { kind: 'wholeNumber' };
          });
        },
      );
      SharedFormRules.wholeNumber(modifier.fromLevel, { min: 1, max: 20 });
    },
    { submission: { action: async () => this.addModifier(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  protected readonly kind = computed(() => effectKindOf(this.newModifier().op));

  protected readonly targets = computed(() => (this.kind() === 'roll' ? ROLL_TARGETS : MODIFIER_TARGETS));

  constructor() {
    // a target that isn't a roll can't take advantage; base AC starts at 13 rather than the +1's default
    effect(() => {
      const kind = this.kind();
      untracked(() => {
        const values = this.newModifier();
        if (kind === 'roll' && !ROLL_TARGETS.some((target) => target.target === values.target)) {
          this.newModifier.update((current) => ({ ...current, target: null }));
        }
        if (kind === 'ac_base' && (values.amount ?? 0) < 10) {
          this.newModifier.update((current) => ({ ...current, amount: 13 }));
        }
      });
    });
  }

  private addModifier(): void {
    if (this.saving()) return;
    const values = this.newModifier();
    const body: DndCharacterModels.Characters.CharacterModifierCreate = {
      label: values.label.trim(),
      op: values.op,
      from_level: values.fromLevel,
      ...this.effect(),
    };
    this.run(
      (character) => this.api.addModifier(character.id, body, character.version),
      () => this.resetForm(),
    );
  }

  protected onTarget(target: string | null): void {
    this.newModifier.update((current) => ({ ...current, target }));
  }

  protected onActive(modifier: Modifier, active: boolean): void {
    this.run((character) => this.api.updateModifier(character.id, modifier.id, { active }, character.version));
  }

  protected onRemove(modifier: Modifier): void {
    this.run((character) => this.api.deleteModifier(character.id, modifier.id, character.version));
  }

  private effect(): { target: string; value: unknown } {
    const values = this.newModifier();
    switch (this.kind()) {
      case 'roll':
        return { target: values.target ?? '', value: true };
      case 'damage':
        return { target: DEFENSE_TARGET, value: values.damage };
      case 'ac_base':
        return { target: 'ac', value: { value: values.amount, add_dex: values.addDex } };
      default:
        return { target: values.target ?? '', value: values.amount };
    }
  }

  private resetForm(): void {
    this.newModifier.update((current) => ({
      ...current,
      label: '',
      amount: 1,
      damage: null,
      fromLevel: null,
    }));
    this.modifierForm().reset();
  }

  private run(write: (character: Character) => Observable<Character>, done?: () => void): void {
    this.saving.set(true);
    this.error.set(null);
    write(this.character()).subscribe({
      next: () => {
        this.saving.set(false);
        done?.();
        this.changed.emit();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.error.set(getErrorMessage(error));
        this.changed.emit();
      },
    });
  }
}
