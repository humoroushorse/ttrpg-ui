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
  /** a spell area's; its caster only on area.add */
  caster_character_id?: string;
  spell_name?: string;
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
