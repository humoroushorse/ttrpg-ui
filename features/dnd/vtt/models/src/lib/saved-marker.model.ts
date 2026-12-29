import type { DndDisposition, DndVttLayer } from './vtt-scene.model';
import type { DndSeenBy } from './vtt-token.model';

/**
 * A marker set up once and placed again in any of the campaign's scenes (DMs only). A placed one is a copy: changing
 * this doesn't change those on the map
 */
export interface VttSavedMarkerSchema {
  id: string;
  name: string;
  /** what players see instead: null the name, empty only its number */
  player_name: string | null;
  disposition: DndDisposition;
  player_disposition: DndDisposition | null;
  image_url: string | null;
  size_cells: number;
  layer: DndVttLayer;
  seen_by: DndSeenBy;
  /** the catalog monster it came from, for its stat block */
  monster_id: string | null;
  hp_max: number | null;
  armor_class: number | null;
  sort_order: number;
}

/** A new saved marker (name required) or what changes; null clears an optional field */
export type VttSavedMarkerInput = Partial<Omit<VttSavedMarkerSchema, 'id'>>;

export interface VttSavedMarkerListSchema {
  entities: VttSavedMarkerSchema[];
}
