import { EntityId, SelectEntityId } from '@ngrx/signals/entities';
import { SharedModels } from '@ttrpg-ui/shared/models';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';

/** The source an entry is printed in, as entries carry it */
export interface SourceRef {
  id: string;
  /** mm_2024; the first part of the entry's URL */
  slug: string;
  name: string;
  /** MM */
  name_short: string;
}

export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export const ABILITIES: readonly Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/** A trait, action or reaction. Its text is the catalog's HTML, sanitized by [innerHTML] where it's shown */
export interface StatBlockEntry {
  name: string;
  description_html: string;
}

/** What the stat block shows but nothing filters on */
export interface StatBlock {
  speed_walk?: number | null;
  speed_fly?: number | null;
  speed_swim?: number | null;
  speed_climb?: number | null;
  speed_burrow?: number | null;
  can_hover?: boolean;
  speed_notes?: string | null;
  ability_scores?: Partial<Record<Ability, number>>;
  /** "+5" */
  saving_throws?: Partial<Record<Ability, string>>;
  skills?: Record<string, string>;
  senses?: string[];
  languages?: string[];
  gear?: string[];
  traits?: StatBlockEntry[];
  actions?: StatBlockEntry[];
  bonus_actions?: StatBlockEntry[];
  reactions?: StatBlockEntry[];
  legendary_actions?: StatBlockEntry[];
  legendary_action_intro?: string | null;
  legendary_action_uses?: number | null;
  spellcasting?: StatBlockEntry[];
  damage_vulnerabilities?: string[];
  damage_resistances?: string[];
  damage_immunities?: string[];
  condition_immunities?: string[];
  environments?: string[];
  source_page?: number | null;
}

/** A monster as the API returns it (go_dnd `api/openapi/dnd.yaml`, `Monster`) */
export interface MonsterSchema {
  id: string;
  source_id: string;
  source: SourceRef;
  /** unique within its source; the last part of the entry's URL */
  slug: string;
  name: string;
  /** "2024" */
  dnd_version: string;
  dnd_version_year: number;
  is_unearthed_arcana: boolean;
  is_homebrew: boolean;
  /** e.g. third_party */
  marks: string[];
  /** HTML: the lore around the stat block */
  description: string;
  /** "Small or Medium" lists both */
  size: string[];
  creature_type: string;
  creature_subtypes: string[];
  alignment: string | null;
  /** null when it's a formula (armor_class_text says) */
  armor_class: number | null;
  /** "natural armor" */
  armor_class_text: string | null;
  hit_points: number | null;
  hit_points_text: string | null;
  /** "3d6", "18d10 + 36" */
  hit_dice: string | null;
  /** "1/4", "21" */
  challenge_rating: string | null;
  xp: number | null;
  proficiency_bonus: number | null;
  initiative_bonus: number | null;
  initiative_score: number | null;
  passive_perception: number | null;
  token_url: string | null;
  /** a creature a spell summons (Summon Beast's spirit) */
  is_summon: boolean;
  /** in the System Reference Document: the ones the table may place */
  is_srd: boolean;
  stat_block: StatBlock;
  created_at: string;
  created_by: string | null;
  updated_at: string;
  updated_by: string | null;
}

export const selectMonsterId: SelectEntityId<MonsterSchema> = (monster) => monster.id;
export const selectMonsterIdKey: EntityId = 'id' as keyof MonsterSchema;

/** The monster page's URL, to this version: /dnd/monsters/:slug?source=:source */
export const monsterRoute = (monster: Pick<MonsterSchema, 'slug' | 'source'>): SharedModels.Route.Link =>
  DndCatalogModels.Catalog.catalogLink('monsters', monster);

/** Smallest to largest, as both APIs sort them (go_dnd `sizeOrder`, py_dnd `MONSTER_SIZES`) */
export const MONSTER_SIZES: readonly string[] = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];

export const CHALLENGE_RATINGS: readonly string[] = [
  '0',
  '1/8',
  '1/4',
  '1/2',
  ...Array.from({ length: 30 }, (_, i) => String(i + 1)),
];

/**
 * The creature types, as both APIs write them (species and monsters). A summoned spirit may have a compound
 * one ("Celestial or Fiend"); the server's filter matches each type in it.
 */
export const CREATURE_TYPES = [
  'Aberration',
  'Beast',
  'Celestial',
  'Construct',
  'Dragon',
  'Elemental',
  'Fey',
  'Fiend',
  'Giant',
  'Humanoid',
  'Monstrosity',
  'Ooze',
  'Plant',
  'Undead',
] as const;
export type CreatureType = (typeof CREATURE_TYPES)[number];

const SIZE_CELLS: Readonly<Record<string, number>> = {
  Tiny: 0.5,
  Small: 1,
  Medium: 1,
  Large: 2,
  Huge: 3,
  Gargantuan: 4,
};

/** Its footprint on a map, in cells, as the server gives its tokens: the largest size it lists */
export function monsterSizeCells(sizes: readonly string[]): number {
  return Math.max(0, ...sizes.map((s) => SIZE_CELLS[s] ?? 0)) || 1;
}
