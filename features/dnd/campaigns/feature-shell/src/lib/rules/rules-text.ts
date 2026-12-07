import { titleWords } from '@ttrpg-ui/shared/util';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';

type Rules = DndCharacterModels.Rules.Rules;
type OptionalRules = DndCharacterModels.Rules.OptionalRules;

export const ABILITY_METHODS: DndCharacterModels.Characters.AbilityMethod[] = [
  'point_buy',
  'standard_array',
  'rolled',
  'manual',
];

export const HP_METHODS: DndCharacterModels.Characters.HpMethod[] = ['average', 'rolled', 'manual'];

export const ENCUMBRANCE: OptionalRules['encumbrance'][] = ['off', 'standard', 'variant'];

/** When the other edition's entries are allowed, in words */
export const OTHER_EDITION_LABELS: Record<DndCharacterModels.Rules.OtherEditionMode, string> = {
  never: 'Never',
  if_missing: "Only where the base edition doesn't have it",
  always: 'Always',
};

/** The on/off optional rules, in words; encumbrance is a choice of three */
export const OPTIONAL_RULES: { key: Exclude<keyof OptionalRules, 'encumbrance'>; label: string }[] = [
  { key: 'feats', label: 'Feats' },
  { key: 'custom_origin', label: 'Custom origin (move ability increases)' },
  { key: 'optional_class_features', label: 'Optional class features' },
  { key: 'multiclass_prerequisites', label: 'Multiclass prerequisites' },
  { key: 'spellbook', label: 'Spellbook (Wizards learn spells into it and prepare from it)' },
];

/** The rule set in words, a line per part, for reading */
export const rulesSummary = (rules: Rules): { label: string; text: string }[] => {
  const other = rules.edition === 2024 ? 2014 : 2024;
  const methods = rules.ability_score_methods.map((method) => {
    if (method === 'point_buy') return `Point Buy (${rules.point_buy_budget} points)`;
    if (method === 'rolled') return `Rolled (last ${rules.rolled_sets_kept} sets kept)`;
    return titleWords(method);
  });
  const optional = OPTIONAL_RULES.filter((o) => rules.optional_rules[o.key]).map((o) => o.label);
  if (rules.optional_rules.encumbrance !== 'off') {
    optional.push(`${titleWords(rules.optional_rules.encumbrance)} encumbrance`);
  }
  const extras = [
    rules.allow_unearthed_arcana && 'Unearthed Arcana',
    rules.allow_playtest && 'playtest content',
  ].filter(Boolean);
  return [
    {
      label: 'Edition',
      text: `${rules.edition}; ${other} content: ${OTHER_EDITION_LABELS[rules.other_edition.default].toLowerCase()}`,
    },
    { label: 'Extra content', text: extras.length ? extras.join(' and ') : 'No Unearthed Arcana or playtest' },
    { label: 'Sources', text: rules.sources.allow ? rules.sources.allow.join(', ') : 'Every source' },
    {
      label: 'Ability scores',
      text: `${methods.join(', ')}; ${titleWords(rules.ability_score_default)} by default`,
    },
    {
      label: 'Hit points',
      text: `${rules.hp_methods.map(titleWords).join(', ')}; ${titleWords(rules.hp_default)} by default`,
    },
    { label: 'Optional rules', text: optional.length ? optional.join(', ') : 'None' },
  ];
};
