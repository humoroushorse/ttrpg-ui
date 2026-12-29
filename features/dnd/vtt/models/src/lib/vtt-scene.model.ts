export type DndVttRole = 'dm' | 'player';
export type DndVttLayer = 'tokens' | 'dm';
export type DndDisposition = 'party' | 'friendly' | 'neutral' | 'hostile';
export type DndTokenKind = 'character' | 'marker';
export type DndVttGridType = 'square' | 'none';
/** How a hostile marker the DM doesn't name shows up for players: "#3", or its own name */
export type DndTokenReveal = 'numbers' | 'names';
export type DndVttImageType = 'image/avif' | 'image/webp' | 'image/png' | 'image/jpeg' | 'image/gif';

export interface VttBackgroundSourceSchema {
  url: string;
  type?: DndVttImageType;
}

/** Whole cells from the scene's top-left */
export interface VttSceneSettingsSchema {
  token_reveal: DndTokenReveal;
  /** `#rrggbb` */
  grid_color: string;
  grid_opacity: number;
}

/**
 * How characters get onto a scene: the DM places them; they're placed in the arrival zone as their
 * player arrives; or players place their own
 */
export type DndArrival = 'dm' | 'auto' | 'players';
/** Who places summons and familiars (markers a character controls) */
export type DndSummons = 'dms' | 'players';

/** The table's settings; everyone is sent them */
export interface VttTableSettingsSchema {
  arrival: DndArrival;
  summons: DndSummons;
  /** a character's summons per scene, when players place them */
  summons_per_character: number;
  /** what players see of markers' hit points: the cue, or a locked bar */
  marker_health: 'cue' | 'hidden';
  /** players: players draw spell areas for characters they play */
  spell_areas: 'dms' | 'players';
  /** who may cast a spell of 1st level or higher without a slot */
  cast_without_slot: 'players' | 'dms';
  /** who brings a dead character back (health.revive) */
  revive: 'dms' | 'players';
}

export const DND_TABLE_SETTINGS_DEFAULT: VttTableSettingsSchema = {
  arrival: 'dm',
  summons: 'dms',
  summons_per_character: 8,
  marker_health: 'cue',
  spell_areas: 'dms',
  cast_without_slot: 'players',
  revive: 'dms',
};

export interface VttSceneSchema {
  id: string;
  campaign_id: string;
  /** null for players too: the tree is DM-only */
  parent_id: string | null;
  sort_order: number;
  name: string;
  background_sources: VttBackgroundSourceSchema[];
  grid_type: DndVttGridType;
  width_cells: number;
  height_cells: number;
  /** image pixels per cell */
  cell_px: number;
  grid_offset_x: number;
  grid_offset_y: number;
  /** what a cell is worth, in grid_units */
  grid_distance: number;
  grid_units: string;
  settings: VttSceneSettingsSchema;
  /** DMs only; null: no start layout, so no reset */
  start_saved_at: string | null;
  /** in the trash list only: when it was trashed (a subtree trashed together shares it) */
  deleted_at?: string;
  created_at: string;
  updated_at: string;
}

/** Newest first */
export interface VttTrashSchema {
  entities: VttSceneSchema[];
  /** how long a trashed scene can be restored */
  keep_days: number;
}

export interface VttSceneListSchema {
  active_scene_id: string | null;
  entities: VttSceneSchema[];
}

/** A scene create (name, width_cells and height_cells required) or patch */
export interface VttSceneFields {
  name?: string;
  parent_id?: string | null;
  sort_order?: number;
  background_sources?: VttBackgroundSourceSchema[];
  grid_type?: DndVttGridType;
  width_cells?: number;
  height_cells?: number;
  cell_px?: number;
  grid_offset_x?: number;
  grid_offset_y?: number;
  grid_distance?: number;
  grid_units?: string;
  settings?: Partial<VttSceneSettingsSchema>;
}
