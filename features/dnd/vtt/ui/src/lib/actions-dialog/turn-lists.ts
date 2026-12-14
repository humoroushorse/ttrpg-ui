import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Action = DndVttModels.Spells.VttActionEntrySchema;
type Spell = DndVttModels.Spells.VttSpellEntrySchema;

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
 * An action, bonus action or reaction's list: Favorites, Recently used, the standard actions, then the spells cast
 * with it (from `source`), and for an action, the spells that take longer. Empty sections are left out
 */
export function turnSections(
  lists: DndVttModels.Spells.VttCharacterActionsSchema | null,
  uses: DndVttModels.Spells.DndTurnUse,
  source: DndSpellSource,
  every: readonly Spell[] = [],
): DndTurnSection[] {
  if (!lists) return [];
  const actions = lists.actions
    .filter((a) => a.uses === uses)
    .map((entry): DndTurnEntry => ({ kind: 'action', entry }));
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
    { title: uses === 'bonus_action' ? 'Cunning Action' : 'Actions', entries: actions },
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
