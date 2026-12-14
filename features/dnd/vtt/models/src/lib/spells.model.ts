import type { DndCastShape } from './area.model';
import { roundsLeft, type VttEffectDeadlineSchema, type VttEncounterSchema } from './encounter.model';
import type { DndPlayTarget } from './vtt.model';
import type { VttCellRun } from '@ttrpg-ui/shared/vtt/models';

/**
 * Casting and a turn's actions at the table (docs/vtt/lld-dnd.md, "Casting from the sheet and active spells" and
 * "Actions and movement on a turn"); go_dnd's tabletop.yaml
 */

/** What a cast spends: a slot of its level, a pact slot, or none */
export type DndSlotKind = 'slot' | 'pact' | 'none';
/** placed: its area is on the map; waiting: to be placed; none: cast without the map */
export type DndSpellPlacement = 'placed' | 'waiting' | 'none';
/** What something takes on the turn */
export type DndTurnUse = 'action' | 'bonus_action' | 'reaction';
/** A spell's casting time, as the lists group it: longer is a minute or more */
export type DndCastingTime = DndTurnUse | 'longer';
export type DndRest = 'short' | 'long';
export type DndDurationUnit = 'rounds' | 'minutes' | 'hours' | 'days';
/**
 * Why an active spell ended: its caster ended it, its concentration did, cancelled while waiting, placed (no
 * duration), or its time ran out (in a fight, or with a rest)
 */
export type DndSpellEndReason = 'ended' | 'concentration' | 'cancelled' | 'placed' | 'expired';

export interface DndSpellDuration {
  amount: number;
  unit: DndDurationUnit;
}

/** A character's cast, kept until it ends */
export interface VttActiveSpellSchema {
  id: string;
  character_id: string;
  /** null once the catalog spell is gone */
  spell_id: string | null;
  spell_name: string;
  /** 0 for a cantrip */
  level: number;
  slot: DndSlotKind;
  concentration: boolean;
  placement: DndSpellPlacement;
  duration?: DndSpellDuration;
  cast_scene_id?: string;
  /** in a fight: the round, and whose turn it was */
  cast_round?: number;
  cast_combatant_id?: string;
  /** kept when a fight that counted it down ended */
  rounds_left?: number;
  /** in a fight with its caster: the start of the caster's turn it ends at */
  deadline?: VttEffectDeadlineSchema;
  area_ids: string[];
  cast_at: string;
}

/** A cast's area: area.add's fields for a spell area; the kind, caster and spell are the cast's */
export interface DndCastArea {
  cells: VttCellRun[];
  shape?: DndCastShape | null;
  caster_token_id?: string | null;
  follows_caster?: boolean;
  name?: string;
  description?: string | null;
  shown?: boolean;
}

/** spell.cast; left out: the spell's level, a slot (none for a cantrip), cast without the map */
export interface DndSpellCast {
  character_id: string;
  spell_id: string;
  level?: number;
  slot?: DndSlotKind;
  concentration?: boolean;
  duration_amount?: number;
  duration_unit?: DndDurationUnit;
  /** on the map now */
  area?: DndCastArea;
  /** its area to be placed later */
  waiting?: boolean;
  uses?: DndTurnUse;
}

/** The commands of casting, slots, rests and the turn's actions and movement */
export type DndTurnCommand =
  | (DndSpellCast & { type: 'spell.cast' })
  | { type: 'spell.place'; active_spell_id: string; area: DndCastArea }
  | { type: 'spell.cancel' | 'spell.end'; active_spell_id: string }
  | { type: 'slots.update'; character_id: string; slots_used?: number[]; pact_slots_used?: number }
  | { type: 'rest'; rest: DndRest; character_ids: string[] }
  /** entry_key: an attack's or a feature's own, for Recently used (required with action feature) */
  | (DndPlayTarget & { type: 'action.take'; action: string; uses?: DndTurnUse; entry_key?: string })
  | (DndPlayTarget & { type: 'stand.up' })
  | { type: 'move.request'; token_id: string; x: number; y: number; path?: number[][] }
  | { type: 'move.refuse'; request_id: string; user_id: string; token_id: string }
  | { type: 'move.undo' };

/** A standard action; an attack the sheet has; a feature (or a monster's action) whose text names what it takes */
export type DndActionKind = 'standard' | 'attack' | 'feature';

/** An entry of the lists besides the spells */
export interface VttActionEntrySchema {
  /** action:<code>, bonus_action:<code>, attack:<slug> or feature:<slug>: the star's key */
  key: string;
  /** action.take's action: a standard action's code, attack, or feature */
  code: string;
  name: string;
  uses: DndTurnUse;
  kind: DndActionKind;
  /** an attack's numbers ("+5 to hit, 1d8+3 Slashing"), a feature's first sentence */
  detail?: string;
  /** a feature's class, subclass or species; "Stat block" for a monster's */
  source?: string;
  favorite: boolean;
  used_at?: string;
}

/** A spell in the lists */
export interface VttSpellEntrySchema {
  key: string;
  spell_id: string;
  name: string;
  slug: string;
  source_slug: string;
  level: number;
  uses: DndCastingTime;
  /** one that takes longer */
  casting_unit?: 'minute' | 'hour';
  casting_amount?: number;
  ritual: boolean;
  concentration: boolean;
  /** instantaneous: not kept as an active spell */
  duration_kind?: string;
  duration?: DndSpellDuration;
  area_shapes: string[];
  has_summon: boolean;
  /** one it has (Your spells); else one it could prepare (All you can cast) */
  yours: boolean;
  favorite: boolean;
  used_at?: string;
  /** the sheet's: "class", or the feat's or trait's name; a granted one's uses ("1/long rest") */
  from?: string;
  limited?: string;
  /** in the spellbook, not prepared (the spellbook rule) */
  in_book?: boolean;
}

/** GET /characters/{id}/spells: the sheet's Spells card */
export interface VttCharacterSpellsSchema {
  character_id: string;
  spells: VttSpellEntrySchema[];
}

/** GET .../characters/{character_id}/actions, or a marker's (.../tokens/{token_id}/actions) */
export interface VttCharacterActionsSchema {
  character_id?: string;
  token_id?: string;
  edition: 2014 | 2024;
  actions: VttActionEntrySchema[];
  spells: VttSpellEntrySchema[];
}

export interface VttSpellPayload {
  spell: VttActiveSpellSchema;
}
export interface VttSpellEndedPayload {
  active_spell_id: string;
  character_id: string;
  spell_name: string;
  reason: DndSpellEndReason;
}
export interface VttSpellInstantPayload {
  character_id: string;
  spell_name: string;
  level: number;
  slot: DndSlotKind;
}
/** DMs: a player asks to move past its speed */
export interface VttMoveRequestedPayload {
  request_id: string;
  token_id: string;
  x: number;
  y: number;
  path?: number[][];
  feet: number;
  left: number;
  user_id: string;
}
export interface VttMoveRefusedPayload {
  request_id: string;
  user_id: string;
  token_id: string;
}

/** A refused move's code: offer to ask the DM */
export const PAST_SPEED = 'PAST_SPEED';

/** The rounds a spell has left: counting down in `encounter`, or kept from the last fight; null when neither */
export function spellRoundsLeft(spell: VttActiveSpellSchema, encounter: VttEncounterSchema | null): number | null {
  if (spell.deadline) return roundsLeft(spell.deadline, encounter);
  return spell.rounds_left ?? null;
}

/** Spell levels as people say them: 1st, 2nd, 3rd, 4th */
export function ordinal(level: number): string {
  const suffix = level === 1 ? 'st' : level === 2 ? 'nd' : level === 3 ? 'rd' : 'th';
  return `${level}${suffix}`;
}

/** The catalog's fields a spell needs in the action lists */
export const EVERY_SPELL_FIELDS =
  'id,name,slug,source,level,activation_cost,activation_amount,is_ritual,duration_kind,duration_amount,duration_unit,sustain,area_shapes,has_summon';

/** A catalog spell as GET /spells/query returns those fields */
export interface DndCatalogSpellRow {
  id: string;
  name: string;
  slug: string;
  source: { slug: string };
  level: number;
  activation_cost: string | null;
  activation_amount: number | null;
  is_ritual: boolean;
  duration_kind: string | null;
  duration_amount: number | null;
  duration_unit: string | null;
  sustain: string | null;
  area_shapes: string[] | null;
  has_summon: boolean | null;
}

const UNITS: Record<string, DndDurationUnit> = { round: 'rounds', minute: 'minutes', hour: 'hours', day: 'days' };

/** A catalog spell as a list's entry: not one of the character's own, no star until the lists say */
export function spellEntryOf(row: DndCatalogSpellRow): VttSpellEntrySchema {
  const cost = row.activation_cost;
  const uses: DndCastingTime =
    cost === 'bonus_action' || cost === 'reaction' ? cost : cost === 'minute' || cost === 'hour' ? 'longer' : 'action';
  const unit = row.duration_unit ? UNITS[row.duration_unit] : undefined;
  return {
    key: `spell:${row.id}`,
    spell_id: row.id,
    name: row.name,
    slug: row.slug,
    source_slug: row.source.slug,
    level: row.level,
    uses,
    ...(uses === 'longer' && (cost === 'minute' || cost === 'hour')
      ? { casting_unit: cost, casting_amount: row.activation_amount ?? 1 }
      : {}),
    ritual: row.is_ritual,
    concentration: row.sustain === 'concentration',
    ...(row.duration_kind ? { duration_kind: row.duration_kind } : {}),
    ...(unit && row.duration_amount ? { duration: { amount: row.duration_amount, unit } } : {}),
    area_shapes: row.area_shapes ?? [],
    has_summon: !!row.has_summon,
    yours: false,
    favorite: false,
  };
}
