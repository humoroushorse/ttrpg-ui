import { TitleCasePipe } from '@angular/common';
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
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { MatAutocompleteModule, type MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { form, FormField, FormRoot, maxLength, pattern, required, validate } from '@angular/forms/signals';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';

type SpellPick = DndCatalogModels.SpellSearch.SpellPick;
type Give = DndCampaignModels.Campaigns.CampaignGive;
/** feature: sent as a custom effect with the feature's key */
type FormKind = DndVttModels.Vtt.DndEffectKind | 'feature';
const NAMED: readonly FormKind[] = ['spell', 'custom'];

/** the skills a spell's rules can ask for (Guidance 2024) */
const SKILLS: readonly { code: string; name: string }[] = [
  'acrobatics',
  'animal_handling',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'intimidation',
  'investigation',
  'medicine',
  'nature',
  'perception',
  'performance',
  'persuasion',
  'religion',
  'sleight_of_hand',
  'stealth',
  'survival',
].map((code) => ({
  code,
  name: code
    .split('_')
    .map((w) => (w === 'of' ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' '),
}));

/** a spell another player's character keeps up, which the viewer may add to what they play */
export interface DndHeldSpell {
  casterId: string;
  casterName: string;
  spellName: string;
}

interface NewEffect {
  kind: FormKind;
  condition: DndVttModels.Vtt.DndCondition;
  name: string;
  feature: string;
  polarity: DndVttModels.Vtt.DndPolarity;
  /** empty: until removed */
  duration: number | null;
  unit: DndVttModels.Vtt.DndDurationUnit;
  key: boolean;
  concentration: boolean;
  /** the caster's character */
  source: string | null;
  visibility: DndVttModels.Vtt.DndEffectVisibility;
  endsAt: DndVttModels.Vtt.DndDeadlineAt;
  /** null: the caster's turn, else the current one */
  endsOn: string | null;
  /** what the picked spell's rules ask for (Guidance 2024: a skill code) */
  skill: string;
}

/**
 * Adding an effect to a token: one of the rules' conditions, a spell's effect, what a character gives (Bardic
 * Inspiration) or anything else, good, bad or neutral; key (shown first on the token), held up by a caster's
 * concentration, for how long, and who sees it. Spells have no symbols yet: the token shows their first letters.
 * Add stays clickable: it shows what's missing instead.
 */
@Component({
  selector: 'lib-dnd-effect-form',
  imports: [
    FormField,
    FormRoot,
    MatAutocompleteModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatTooltipModule,
    TitleCasePipe,
  ],
  templateUrl: './dnd-effect-form.component.html',
  styleUrl: './dnd-effect-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndEffectFormComponent {
  /** who can be named as the source: a player's own characters, a DM's every one */
  readonly casters = input<readonly { id: string; name: string; concentratingOn?: string | null }[]>([]);
  readonly held = input<readonly DndHeldSpell[]>([]);
  readonly gives = input<readonly Give[]>([]);
  readonly gm = input(false);
  /**
   * whether the effect goes on something the viewer plays (or they're a DM): "its player and the DM" is
   * offered, and naming a source is optional. Otherwise the viewer casts it, so their character is named
   */
  readonly own = input(false);
  /** while a fight runs: whose turn a duration in rounds can end on */
  readonly combatants = input<readonly { id: string; name: string }[]>([]);
  /** the effects on it the viewer sees: the same one from the same source isn't added twice */
  readonly existing = input<readonly DndVttModels.Vtt.VttEffectSchema[]>([]);
  readonly add = output<DndVttModels.Vtt.DndEffectFields>();

  protected readonly conditions = DndVttModels.Vtt.DND_CONDITIONS;
  protected readonly icons = DndVttModels.Vtt.DND_CONDITION_ICONS;
  protected readonly units = DndVttModels.Vtt.DND_DURATION_UNITS;

  protected readonly newEffect = signal<NewEffect>({
    kind: 'condition',
    condition: 'prone',
    name: '',
    feature: '',
    polarity: 'bad',
    duration: null,
    unit: 'minutes',
    key: false,
    concentration: false,
    source: null,
    visibility: 'all',
    endsAt: 'start',
    endsOn: null,
    skill: '',
  });
  private readonly searchSpells = inject(DndCatalogModels.SpellSearch.DND_SPELL_SEARCH, { optional: true });
  protected readonly skills = SKILLS;
  /** the catalog spell picked from the list: its rules then change rolls (Bless); typing on drops it */
  protected readonly picked = signal<SpellPick | null>(null);
  /** go_dnd takes the caster's catalog spell */
  protected readonly joined = signal<DndHeldSpell | null>(null);
  protected readonly heldPicks = computed(() => {
    const typed = this.spellQuery().trim().toLowerCase();
    return this.held().filter((h) => h.spellName.toLowerCase().includes(typed));
  });
  protected readonly casterChoices = computed(() => {
    const joined = this.joined();
    const casters = this.casters();
    return joined
      ? [...casters, { id: joined.casterId, name: joined.casterName, concentratingOn: joined.spellName }]
      : casters;
  });
  private readonly spellQuery = computed(() => (this.newEffect().kind === 'spell' ? this.newEffect().name : ''));
  protected readonly spellPicks = toSignal(
    toObservable(this.spellQuery).pipe(
      debounceTime(250),
      distinctUntilChanged(),
      switchMap((name) => (this.searchSpells && name.trim() ? this.searchSpells(name) : of([]))),
    ),
    { initialValue: [] as SpellPick[] },
  );
  protected readonly givers = computed(() =>
    this.casters().filter((caster) => this.gives().some((give) => give.character_id === caster.id)),
  );
  protected readonly sourceGives = computed(() =>
    this.gives().filter((give) => give.character_id === this.newEffect().source),
  );
  private readonly featurePicked = computed(
    () => this.sourceGives().find((give) => give.feature === this.newEffect().feature) ?? null,
  );
  protected readonly effectForm = form(
    this.newEffect,
    (fields) => {
      // conditions and features name themselves; blank counts as missing
      required(fields.name, { when: ({ valueOf }) => NAMED.includes(valueOf(fields.kind)) });
      pattern(fields.name, /\S/, { when: ({ valueOf }) => NAMED.includes(valueOf(fields.kind)) });
      required(fields.feature, { when: ({ valueOf }) => valueOf(fields.kind) === 'feature' });
      maxLength(fields.name, 60);
      // the same concentration spell from the same caster is the same casting: the server refuses it
      validate(fields.name, ({ valueOf }) =>
        valueOf(fields.kind) !== 'condition' && this.heldTwice() ? { kind: 'repeated' } : undefined,
      );
      validate(fields.name, ({ valueOf }) =>
        valueOf(fields.kind) === 'spell' && valueOf(fields.name).trim() && !this.picked() && !this.joined()
          ? { kind: 'unpicked' }
          : undefined,
      );
      SharedFormRules.wholeNumber(fields.duration, { min: 1, max: 999 });
      // so does an effect a player puts on someone else's token
      required(fields.source, {
        when: ({ valueOf }) =>
          valueOf(fields.concentration) || ['spell', 'feature'].includes(valueOf(fields.kind)) || !this.own(),
      });
    },
    { submission: { action: async () => this.addEffect(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  protected readonly countsDown = computed(() => {
    const { duration, unit } = this.newEffect();
    return this.combatants().length > 0 && duration !== null && (unit === 'rounds' || unit === 'minutes');
  });

  /** always for someone else's token; for spells and concentration otherwise */
  protected readonly sendsSource = computed(() => {
    const values = this.newEffect();
    return !this.own() || values.concentration || values.kind === 'spell' || values.kind === 'feature';
  });

  /** the source it's sent with */
  private readonly sentSource = computed(() => (this.sendsSource() ? this.newEffect().source : null));
  /** the conditions it has from the source picked: marked, and still offered (two of one is allowed for now) */
  protected readonly conditionsHad = computed(() => {
    const had = this.existing().filter((e) => e.kind === 'condition' && this.fromSource(e));
    return new Set(had.map((e) => e.condition));
  });
  /** the effect on it this one would repeat */
  private readonly repeated = computed(() => {
    const { kind, condition, name } = this.newEffect();
    const typed = (kind === 'feature' ? (this.featurePicked()?.name ?? '') : name).trim().toLowerCase();
    return (
      this.existing().find((e) =>
        kind === 'condition'
          ? e.kind === 'condition' && e.condition === condition && this.fromSource(e)
          : e.kind !== 'condition' && e.name.toLowerCase() === typed && this.fromSource(e),
      ) ?? null
    );
  });

  protected readonly endsConcentration = computed(() => {
    const values = this.newEffect();
    const caster = this.casterChoices().find((c) => c.id === values.source);
    const on = caster?.concentratingOn;
    const name = (values.kind === 'feature' ? (this.featurePicked()?.name ?? '') : values.name).trim();
    if (!values.concentration || !caster || !on || on.toLowerCase() === name.toLowerCase()) return '';
    return `Ends ${caster.name}'s concentration on ${on}`;
  });

  /** a repeat of a spell its caster keeps up: refused, as it's the same casting */
  protected readonly heldTwice = computed(() => this.newEffect().concentration && !!this.repeated()?.concentration);

  /** the repeat, with who it's from, for the field's warning (or error, when held twice) */
  protected readonly repeat = computed(() => {
    const same = this.repeated();
    if (!same) return null;
    const from = this.casterChoices().find((c) => c.id === same.source_character_id)?.name;
    return from ? `${same.name} from ${from} is on it already` : `${same.name} is on it already`;
  });

  constructor() {
    // typing on after a pick: the name isn't that spell's any more
    effect(() => {
      const name = this.newEffect().name;
      if (untracked(this.picked)?.name !== name) untracked(() => this.picked.set(null));
      if (untracked(this.joined)?.spellName !== name) untracked(() => this.joined.set(null));
    });
    // a condition's own polarity until changed by hand: set when the kind or the condition changes, not on
    // the first run, which only reads them
    let started = false;
    effect(() => {
      const kind = this.effectForm.kind().value();
      const condition = this.effectForm.condition().value();
      if (!started) {
        started = true;
        return;
      }
      const polarity =
        kind === 'condition' ? DndVttModels.Vtt.conditionPolarity(condition) : kind === 'feature' ? 'good' : 'neutral';
      untracked(() => this.effectForm.polarity().value.set(polarity));
    });
    // another caster picked: it's their own cast, so the spell is picked from the list again
    effect(() => {
      const source = this.effectForm.source().value();
      if (untracked(this.joined)?.casterId !== source) untracked(() => this.joined.set(null));
    });
    // with several to pick from, nobody until one is picked
    effect(() => {
      const casters = this.casterChoices();
      untracked(() => {
        const source = this.newEffect().source;
        if (source !== null && casters.some((c) => c.id === source)) return;
        const only = casters.length === 1 ? casters[0].id : null;
        if (only !== source) this.effectForm.source().value.set(only);
      });
    });
    // a feature's source is one who gives something, and its feature one of theirs
    effect(() => {
      if (this.effectForm.kind().value() !== 'feature') return;
      const givers = this.givers();
      const source = this.effectForm.source().value();
      const gives = this.sourceGives();
      untracked(() => {
        if (!givers.some((giver) => giver.id === source)) this.effectForm.source().value.set(givers[0]?.id ?? null);
        else if (!gives.some((give) => give.feature === this.newEffect().feature))
          this.effectForm.feature().value.set(gives[0]?.feature ?? '');
      });
    });
  }

  protected pickSpell(event: MatAutocompleteSelectedEvent): void {
    const choice = event.option.value as SpellPick | DndHeldSpell;
    if ('casterId' in choice) {
      this.picked.set(null);
      this.joined.set(choice);
      this.effectForm.name().value.set(choice.spellName);
      this.effectForm.concentration().value.set(true);
      this.effectForm.source().value.set(choice.casterId);
      return;
    }
    this.joined.set(null);
    this.picked.set(choice);
    this.effectForm.name().value.set(choice.name);
    this.effectForm.concentration().value.set(choice.concentration);
  }

  protected spellLabel(spell: SpellPick | DndHeldSpell | string): string {
    if (typeof spell === 'string') return spell;
    return 'casterId' in spell ? spell.spellName : spell.name;
  }

  private fromSource(effect: DndVttModels.Vtt.VttEffectSchema): boolean {
    return (effect.source_character_id ?? null) === this.sentSource();
  }

  private addEffect(): void {
    const values = this.newEffect();
    const picked = this.picked();
    const condition = values.kind === 'condition';
    const give = values.kind === 'feature' ? this.featurePicked() : null;
    this.add.emit({
      effect_kind: values.kind === 'feature' ? 'custom' : values.kind,
      condition: condition ? values.condition : undefined,
      name: condition ? undefined : (give?.name ?? values.name.trim()),
      ...(give ? { feature: give.feature } : {}),
      polarity: values.polarity,
      key: values.key,
      concentration: values.concentration,
      // a caster named without concentration still shows who it's from
      source_character_id: this.sendsSource() ? values.source : null,
      duration_amount: values.duration,
      duration_unit: values.unit,
      visibility: values.visibility,
      ...(this.countsDown() ? { ends_at: values.endsAt, ends_on_combatant_id: values.endsOn ?? undefined } : {}),
      ...(values.kind === 'spell' && picked ? { spell_id: picked.id } : {}),
      // no skill: offered on any check, ticked before the roll it's for
      ...(values.kind === 'spell' && picked?.asksSkill && values.skill ? { choice: values.skill } : {}),
    });
    this.picked.set(null);
    this.joined.set(null);
    // ready for the next one: the kind, condition, polarity, unit, caster and who sees it stay
    this.newEffect.update((fields) => ({ ...fields, name: '', duration: null, key: false, concentration: false }));
    this.effectForm().reset();
  }
}
