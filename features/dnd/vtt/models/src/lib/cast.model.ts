import { DndSpellModels } from '@ttrpg-ui/features/dnd/spells/models';
import { DndCastExclude } from './area.model';

export type DndSpellAreaShape = DndSpellModels.Spells.SpellAreaShape;
export const DND_SPELL_AREA_SHAPES = DndSpellModels.Spells.AREA_SHAPES;

/** A spell as the Spells tab lists it */
export interface DndCastSpell {
  id: string;
  name: string;
  slug: string;
  source: { slug: string };
  level: number;
  dnd_version_year: number;
  range_kind: string | null;
  range_feet: number | null;
  area_shapes: DndSpellAreaShape[] | null;
  has_summon: boolean | null;
}
export const CAST_SPELL_FIELDS =
  'id,name,slug,source,level,dnd_version_year,range_kind,range_feet,area_shapes,has_summon';
/** The list asks for one page; more than this, and the viewer narrows the search */
export const CAST_PAGE_SIZE = 50;

export interface DndCastSpellList {
  total_entities_count: number;
  entities: DndCastSpell[];
}

/** A spell with its VTT block, read when it's picked */
export interface DndCastSpellDetail extends DndCastSpell {
  vtt: DndSpellModels.Spells.VttSpell;
}

/** The Spells tab's two lists: spells with an area, or spells that summon */
export type DndSpellList = 'areas' | 'summons';

/** What the Spells tab asks for; empty shapes: any shape (only for the areas list) */
export interface DndCastQuery {
  list: DndSpellList;
  name: string;
  shapes: DndSpellAreaShape[];
  /** null: any */
  level: number | null;
}

/** Where an area starts: on the caster (self), at a point picked, or on a creature or an object */
export type DndCastOrigin = 'self' | 'point' | 'creature' | 'object';

/** One way a spell's area can be cast (Wall of Fire: a wall or a ring), from its VTT block */
export interface DndCastOption {
  /** its place among the spell's options, kept on the cast (DndCastShape.option) */
  index: number;
  /** the spell's word: sphere, emanation, cone, ... */
  shape: string;
  /** a circle's radius, a cone's or line's length, a cube's side, a wall's length */
  sizeFeet: number;
  /** "up to": the smallest it may be (one grid step when the spell doesn't say) */
  minFeet: number;
  resizable: boolean;
  /** a line's or wall's width; null: one grid step */
  widthFeet: number | null;
  origin: DndCastOrigin;
  /** moves with its caster (an emanation) */
  follows: boolean;
  excludes: DndCastExclude[];
  /** a ring wall or a wall of panels: not drawn yet */
  drawable: boolean;
  /** "20-ft sphere", "60-ft wall" */
  label: string;
}

/** A token's place in a cast area, as seen from its caster */
export type DndCastSide = 'enemy' | 'ally' | 'neutral';

/** A cast area a token is in, filled in by the D&D store */
export interface DndCastMark {
  areaId: string;
  /** "Fireball (Goblin #1)" */
  area: string;
  side: DndCastSide;
}

/** Each side's tile (Material Icons) */
export const DND_CAST_ICONS: Readonly<Record<DndCastSide, string>> = {
  enemy: 'my_location',
  ally: 'shield',
  neutral: 'remove',
};
