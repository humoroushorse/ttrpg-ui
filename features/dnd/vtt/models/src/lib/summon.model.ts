import type { DndDisposition, DndVttLayer } from './vtt-scene.model';
import type { DndSeenBy } from './vtt-token.model';

/** A catalog creature a summon allows */
export interface DndSummonCreature {
  id: string;
  name: string;
  slug: string;
  source_slug: string;
  size: string[];
  creature_type: string;
  challenge_rating: string | null;
  is_srd: boolean;
}

/** Whom a summoned creature answers to: its caster's character, nobody (friendly), or nobody at all */
export type DndSummonControl = 'obeys_you' | 'friendly' | 'uncontrolled';

/** One way to fill a spell's summon (Conjure Animals' "8 beasts of CR 1/4 or lower") */
export interface DndSummonOption {
  /** summon.place's option */
  index: number;
  label: string;
  count: number;
  up_to: boolean;
  control: DndSummonControl;
  /** how control can end ("a Charisma save at the end of each of its turns") */
  control_note: string | null;
  creatures: DndSummonCreature[];
}

/** go_dnd's VttSpellSummons: what a spell can summon, at its own level */
export interface VttSpellSummons {
  spell_id: string;
  name: string;
  slug: string;
  source_slug: string;
  level: number;
  options: DndSummonOption[];
}

/** summon.place, before it names its scene: one creature, from a spell's option or none */
export interface DndSummonPlace {
  monster_id: string;
  controller_character_id: string | null;
  x: number;
  y: number;
  spell_id?: string;
  option?: number;
  /** "Wolf 3"; left out: the creature's name */
  name?: string;
}

/** A catalog creature as the summon panel's search lists it, with no spell */
export interface DndSummonCreatureList {
  total_entities_count: number;
  entities: (Omit<DndSummonCreature, 'source_slug'> & { source: { slug: string } })[];
}
export const SUMMON_CREATURE_FIELDS = 'id,name,slug,source,size,creature_type,challenge_rating,is_srd';

/** What token.update changes from the table page: its layer, who sees it, and (a summon breaking free) its controller and side */
export interface DndTokenChange {
  layer: DndVttLayer;
  seen_by: DndSeenBy;
  controller_character_id: string | null;
  disposition: DndDisposition;
}
