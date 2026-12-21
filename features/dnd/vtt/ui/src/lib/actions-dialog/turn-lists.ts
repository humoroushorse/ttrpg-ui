import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Action = DndVttModels.Spells.VttActionEntrySchema;
type Spell = DndVttModels.Spells.VttSpellEntrySchema;
type LimitedUse = DndVttModels.Spells.VttLimitedUseSchema;

/** Which spells a list shows: those the character has, all it could cast, or (DMs) every spell of the edition */
export type DndSpellSource = 'yours' | 'castable' | 'every';

/** One entry of a list: a standard action or a spell */
export type DndTurnEntry = { kind: 'action'; entry: Action } | { kind: 'spell'; entry: Spell };

export interface DndTurnSection {
  /** its heading */
  title: string;
  entries: DndTurnEntry[];
}

/** How many Recently used shows */
const RECENT = 5;

const keyOf = (e: DndTurnEntry) => e.entry.key;

/**
 * An action, bonus action or reaction's list: Favorites, Recently used, attacks, the standard actions, features and
 * feats (a monster's stat block), items, then the spells cast with it (from `source`), and for an action, the spells
 * that take longer. Empty sections are left out
 */
export function turnSections(
  lists: DndVttModels.Spells.VttCharacterActionsSchema | null,
  uses: DndVttModels.Spells.DndTurnUse,
  source: DndSpellSource,
  every: readonly Spell[] = [],
): DndTurnSection[] {
  if (!lists) return [];
  const ofKind = (kind: DndVttModels.Spells.DndActionKind) =>
    lists.actions
      .filter((a) => a.uses === uses && a.kind === kind)
      .map((entry): DndTurnEntry => ({ kind: 'action', entry }));
  const attacks = ofKind('attack');
  const standard = ofKind('standard');
  const features = [...ofKind('feature'), ...ofKind('feat')];
  const items = ofKind('item');
  // uses but no cost named (Lucky): offered with every list, and picking one only spends a use
  const other = lists.actions
    .filter((a) => a.uses === 'other')
    .map((entry): DndTurnEntry => ({ kind: 'action', entry }));
  const actions = [...attacks, ...standard, ...features, ...items, ...other];
  const monster = lists.actions.some((a) => a.uses === uses && a.source === 'Stat block');
  const spells = source === 'every' ? every : lists.spells.filter((s) => source === 'castable' || s.yours);
  const castWith = spells.filter((s) => s.uses === uses).map((entry): DndTurnEntry => ({ kind: 'spell', entry }));
  const longer =
    uses === 'action'
      ? spells.filter((s) => s.uses === 'longer').map((entry): DndTurnEntry => ({ kind: 'spell', entry }))
      : [];
  const all = [...actions, ...castWith, ...longer];
  const favorites = all.filter((e) => e.entry.favorite);
  const starred = new Set(favorites.map(keyOf));
  const recent = all
    .filter((e) => e.entry.used_at && !starred.has(keyOf(e)))
    .sort((a, b) => (b.entry.used_at ?? '').localeCompare(a.entry.used_at ?? ''))
    .slice(0, RECENT);
  const sections: DndTurnSection[] = [
    { title: 'Favorites', entries: favorites },
    { title: 'Recently used', entries: recent },
    { title: 'Attacks', entries: attacks },
    { title: uses === 'bonus_action' ? 'Bonus actions' : 'Actions', entries: standard },
    { title: monster ? 'Stat block' : 'Features', entries: features },
    { title: 'Items', entries: items },
    { title: 'Other', entries: other },
    { title: 'Spells', entries: castWith },
    { title: 'Takes longer', entries: longer },
  ];
  return sections.filter((s) => s.entries.length > 0);
}

/** A spell's line under its name: "3rd level · concentration · 10 minutes · emanation" */
export function spellMeta(spell: Spell): string {
  const level = spell.level ? `${DndVttModels.Spells.ordinal(spell.level)} level` : 'Cantrip';
  const casting = spell.casting_unit
    ? `${spell.casting_amount ?? 1} ${spell.casting_unit}${(spell.casting_amount ?? 1) > 1 ? 's' : ''} to cast`
    : '';
  const duration =
    spell.duration_kind === 'instantaneous'
      ? 'instantaneous'
      : spell.duration
        ? `${spell.duration.amount} ${spell.duration.amount === 1 ? spell.duration.unit.replace(/s$/, '') : spell.duration.unit}`
        : '';
  return [
    level,
    spell.ritual ? 'ritual' : '',
    casting,
    spell.concentration ? 'concentration' : '',
    duration,
    spell.area_shapes.join(', '),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The heading's word for what it takes */
export function usesLabel(uses: DndVttModels.Spells.DndTurnUse): string {
  return uses === 'bonus_action' ? 'Bonus action' : uses === 'reaction' ? 'Reaction' : 'Action';
}

/** An action entry's line under its name: its numbers or first sentence, where it comes from, what's left of it */
export function actionMeta(action: DndVttModels.Spells.VttActionEntrySchema, limited?: LimitedUse): string {
  const source = action.source && action.source !== 'Stat block' ? action.source : '';
  const item = action.item;
  const charges = item?.charges_max
    ? `${chargesLine(item)}${item.recharge_pending ? ', recharge to roll' : ''}`
    : item?.used_up && item.quantity !== undefined
      ? `${item.quantity} left`
      : '';
  return [action.detail ?? '', source, limited ? limitedLine(limited) : '', charges].filter(Boolean).join(' · ');
}

/** "2 of 3 left", "4 of 5 points left" */
export function limitedLine(use: LimitedUse): string {
  return `${use.max - use.used} of ${use.max}${use.pool ? ' points' : ''} left`;
}

/** "4 of 7 charges left" */
export function chargesLine(item: DndVttModels.Spells.VttActionItemSchema): string {
  const max = item.charges_max ?? 0;
  return `${max - item.charges_used} of ${max} charges left`;
}

/** What a limited use's rests give back: "Long rest", "Short or long rest", "One back on a short rest" */
export function restLine(use: LimitedUse): string {
  if (use.short_rest_regains === 'all') return 'Short or long rest';
  return use.short_rest_regains === 'one' ? 'One back on a short rest, all on a long rest' : 'Long rest';
}

/** The sheet's Actions tab filter */
export type DndSheetFilter = 'all' | 'attack' | DndVttModels.Spells.DndActionUses | 'limited';

export interface DndSheetSection {
  uses: DndVttModels.Spells.DndActionUses;
  title: string;
  /** the standard actions, shown as one line */
  standard: Action[];
  /** features, feats and items */
  entries: Action[];
}

const SHEET_USES: { uses: DndVttModels.Spells.DndActionUses; title: string }[] = [
  { uses: 'action', title: 'Actions' },
  { uses: 'bonus_action', title: 'Bonus actions' },
  { uses: 'reaction', title: 'Reactions' },
  { uses: 'other', title: 'Other' },
];

/**
 * The sheet's sections by what they take, for a filter: all of them, or the one it names. Attacks are the sheet's
 * own table and limited uses their own list, so neither is here. Empty sections are left out
 */
export function sheetSections(actions: readonly Action[], filter: DndSheetFilter): DndSheetSection[] {
  return SHEET_USES.filter(({ uses }) => filter === 'all' || filter === uses)
    .map(({ uses, title }) => ({
      uses,
      title,
      standard: actions.filter((a) => a.uses === uses && a.kind === 'standard'),
      entries: actions.filter((a) => a.uses === uses && a.kind !== 'standard' && a.kind !== 'attack'),
    }))
    .filter((s) => s.standard.length || s.entries.length);
}
