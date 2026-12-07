import { DndMonsterModels } from '@ttrpg-ui/features/dnd/monsters/models';

/**
 * Monsters as the table uses them: DM tools' list and monster.place (docs/vtt/lld-dnd.md, "Monster
 * instances"). The catalog's own shapes are in @ttrpg-ui/features/dnd/monsters/models.
 */

export type DndMonster = DndMonsterModels.Monsters.MonsterSchema;

export type DndEdition = 2014 | 2024;

/** A row of the DM's monster list */
export type DndMonsterSummary = Pick<
  DndMonster,
  | 'id'
  | 'name'
  | 'size'
  | 'creature_type'
  | 'challenge_rating'
  | 'hit_points'
  | 'armor_class'
  | 'dnd_version_year'
  | 'token_url'
  | 'is_srd'
>;

export const MONSTER_LIST_FIELDS =
  'id,name,size,creature_type,challenge_rating,hit_points,armor_class,dnd_version_year,token_url,is_srd';

/** The list asks for one page; more than this, and the DM narrows the search */
export const MONSTER_PAGE_SIZE = 50;

export interface DndMonsterList {
  total_entities_count: number;
  entities: DndMonsterSummary[];
}

/** What the stat block panel reads */
export const MONSTER_FIELDS = `${MONSTER_LIST_FIELDS},source,slug,creature_subtypes,alignment,armor_class_text,hit_points_text,hit_dice,xp,proficiency_bonus,initiative_bonus,initiative_score,passive_perception,stat_block`;

export const DND_CHALLENGE_RATINGS = DndMonsterModels.Monsters.CHALLENGE_RATINGS;
export const DND_CREATURE_TYPES = DndMonsterModels.Monsters.CREATURE_TYPES;
export const monsterSizeCells = DndMonsterModels.Monsters.monsterSizeCells;

/** What the DM's monster list asks for; null: any */
export interface DndMonsterQuery {
  name: string;
  challengeRating: string | null;
  creatureType: string | null;
}

export type DndMonsterHitPoints = 'average' | 'rolled';

/** monster.place, before it names its scene */
export interface DndMonsterPlace {
  monsterId: string;
  count: number;
  hitPoints: DndMonsterHitPoints;
  /** on the DM layer, hidden from players */
  hidden: boolean;
  /** for finding a free spot when none was picked */
  sizeCells: number;
  /** the first one's top-left; null: the nearest free spot to the middle */
  at: { x: number; y: number } | null;
}
