import { VttCellRun, VttTone } from '@ttrpg-ui/shared/vtt/models';

/** go_dnd's VttArea kinds: the DM draws any; players spell areas, when the table lets them */
export type DndAreaKind = 'arrival' | 'difficult_terrain' | 'trap' | 'spell' | 'other';
export type DndDrawnAreaKind = DndAreaKind;
/** DM tools → Areas' groups; the arrival zone is in the Tokens tab, where arrivals are */
export const DND_DRAWN_AREA_KINDS: readonly DndDrawnAreaKind[] = ['difficult_terrain', 'trap', 'spell', 'other'];

/** go_dnd's VttArea; players get one only while it's on and shown to them */
export interface VttAreaSchema {
  id: string;
  scene_id: string;
  kind: DndAreaKind;
  name: string;
  /** null: its kind's */
  description: string | null;
  /** off: only the DMs see it, faded, and it does nothing */
  active: boolean;
  shown: boolean;
  /** the measure tool counts double movement over it */
  difficult: boolean;
  /** runs per row, [y, x_from, x_to] */
  cells: VttCellRun[];
  /** a spell area's: who cast it (whose player always sees it while it's on), and what */
  caster_character_id?: string;
  spell_name?: string;
  /** a cast's (the Spells tab): the catalog spell, the token cast from, the shape as cast, moving with that token */
  spell_id?: string;
  caster_token_id?: string;
  shape?: DndCastShape;
  follows_caster?: boolean;
  /** who drew it: a player's freeform spell area is theirs */
  created_by?: string;
  /** a cast of a character's spell: the active spell it ends with */
  active_spell_id?: string;
  /** an instantaneous spell's shape: it goes when the fight's turn moves on */
  ends_with_turn?: boolean;
}

/** Whom a spell's area leaves out */
export type DndCastExclude = 'caster' | 'chosen_creatures';

/** go_dnd's VttCastShape: a cast's shape as cast, in cells (points) and feet (sizes), for editing it */
export interface DndCastShape {
  /** the spell's own word: sphere, emanation, cone, ... */
  kind: string;
  /** which of the spell's area options */
  option: number;
  origin: [number, number];
  /** where a cone, line or wall points */
  toward?: [number, number];
  size_feet: number;
  width_feet?: number;
  excludes?: DndCastExclude[];
}

export interface DndAreaKindInfo {
  label: string;
  /** what hovering one says when it has no description of its own */
  description: string | null;
  tone: VttTone;
}

export const AREA_KINDS: Readonly<Record<DndAreaKind, DndAreaKindInfo>> = {
  arrival: { label: 'Arrival zone', description: 'Where arriving characters are placed', tone: 'info' },
  difficult_terrain: { label: 'Difficult terrain', description: 'Costs double movement', tone: 'warn' },
  trap: { label: 'Trap', description: 'A trap', tone: 'bad' },
  spell: { label: 'Spell', description: null, tone: 'primary' },
  other: { label: 'Other', description: null, tone: 'neutral' },
};

/**
 * A player's own spell area, which they change and remove themselves: cast by a character they play (`mine`), or drawn
 * by them with no caster
 */
export function ownSpellArea(area: VttAreaSchema, mine: ReadonlySet<string>, userId: string | null): boolean {
  if (area.kind !== 'spell') return false;
  if (area.caster_character_id) return mine.has(area.caster_character_id);
  return !area.caster_token_id && !!userId && area.created_by === userId;
}

/** What hovering it says: its own description, or its kind's */
export function areaDescription(area: VttAreaSchema): string | null {
  return area.description ?? AREA_KINDS[area.kind].description;
}

/** area.add, area.update: left out is unchanged */
export interface DndAreaFields {
  name?: string;
  /** null: the kind's */
  description?: string | null;
  active?: boolean;
  shown?: boolean;
  difficult?: boolean;
  cells?: VttCellRun[];
  /** a spell area's; its caster by character only on area.add */
  caster_character_id?: string;
  spell_name?: string;
  /** a cast's; the spell only on area.add (its name when spell_name is left out). null: no caster */
  spell_id?: string;
  caster_token_id?: string | null;
  shape?: DndCastShape;
  follows_caster?: boolean;
}

export interface VttAreaPayload {
  area: VttAreaSchema;
}

export interface VttAreaRemovedPayload {
  area_id: string;
}

/** DMs only: a token moved into a trap hidden from players */
export interface VttAreaEnteredPayload {
  area_id: string;
  token_id: string;
}
