import { DndCastMark } from './cast.model';
import type { DndTokenCombat } from './encounter.model';
import type { DndMonsterPlace } from './monster.model';
import type { VttTokenHealthSchema } from './play.model';
import type { DndPolarity } from './vtt-effect-fields.model';
import type { DndDisposition, DndTokenKind, DndVttLayer } from './vtt-scene.model';

/** A token as the caller may see it: for players, the server already swapped in what the DM shows them */
export interface VttTokenSchema {
  id: string;
  scene_id: string;
  kind: DndTokenKind;
  character_id: string | null;
  controller_character_id: string | null;
  /** may be empty: show the number only */
  name: string;
  number: number | null;
  disposition: DndDisposition;
  image_url: string | null;
  /** top-left corner, in cells */
  x: number;
  y: number;
  size_cells: number;
  layer: DndVttLayer;
  can_move: boolean;
  /** DMs only */
  player_name?: string | null;
  /** DMs only */
  player_disposition?: DndDisposition | null;
  /** DMs only: the catalog monster it was placed from */
  monster_id?: string;
  /** not seen by everyone: only the DMs and whoever plays it (sent only to them) */
  seen_by?: DndSeenBy;
  /** a character token's hit points and conditions, once anyone changed them or opened its card */
  health?: VttTokenHealthSchema;
  /** none of the players who play its character is on its scene */
  away?: boolean;
  /** DMs only, while away: the scenes its players are on */
  away_in?: string[];
}

/** The 2024 conditions (exhaustion has its own level) */
export const DND_CONDITIONS = [
  'blinded',
  'charmed',
  'deafened',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
] as const;
export type DndCondition = (typeof DND_CONDITIONS)[number];

/** Material Icons glyphs */
export const DND_CONDITION_ICONS: Record<DndCondition, string> = {
  blinded: 'visibility_off',
  charmed: 'favorite',
  deafened: 'hearing_disabled',
  frightened: 'sentiment_very_dissatisfied',
  grappled: 'pan_tool',
  incapacitated: 'block',
  invisible: 'blur_on',
  paralyzed: 'pause_circle',
  petrified: 'terrain',
  poisoned: 'sick',
  prone: 'airline_seat_flat',
  restrained: 'link',
  stunned: 'flare',
  unconscious: 'bedtime',
};
/** Exhaustion's symbol; its level goes on it */
export const DND_EXHAUSTION_ICON = 'battery_alert';
/** Concentration's, on the caster's token; down's, on a token at 0 hit points; a hidden HP bar's */
export const DND_CONCENTRATION_ICON = 'self_improvement';
export const DND_DOWN_ICON = 'dangerous';
export const DND_REACTION_USED_ICON = 'do_not_touch';
export const DND_HIDDEN_HEALTH_ICON = 'lock';
/** What 'good' and 'bad' default to for a condition: all hurt except being invisible */
export const conditionPolarity = (condition: DndCondition): DndPolarity => (condition === 'invisible' ? 'good' : 'bad');
/**
 * What players see of hit points they can't see in numbers; hidden: a marker whose health the table
 * keeps from players; '' while the maximum isn't known
 */
export type DndHealthCue = 'healthy' | 'wounded' | 'bloodied' | 'down' | 'hidden' | '';

/** What D&D keeps on the core's VttScene.data */
/** What D&D keeps on the core's VttToken.data; the core never reads it */
export interface DndTokenData {
  kind: DndTokenKind;
  characterId: string | null;
  controllerCharacterId: string | null;
  /** "#3" */
  number: number | null;
  /** as this viewer may see it */
  disposition: DndDisposition;
  /** DMs only: what players see instead */
  playerName: string | null;
  /** DMs only */
  playerDisposition: DndDisposition | null;
  /** DMs only: the catalog monster it was placed from */
  monsterId: string | null;
  /** players_of_it: the other players aren't sent it */
  seenBy: DndSeenBy;
  /** a character's hit points and conditions, as this viewer may see them */
  health: VttTokenHealthSchema | null;
  /** none of its players is on this scene (a split party); DMs also get the scenes they're on */
  away: boolean;
  awayIn: string[];
  /** filled in by the D&D store, not the server */
  combat: DndTokenCombat | null;
  /** the cast areas it's in (the D&D store's) */
  casts: DndCastMark[] | null;
  /** the others whose footprints overlap its own, as this viewer sees them (the D&D store's); Tiny ones never */
  sharing?: readonly string[];
}

/** token.away: tokens went away or came back as players moved; away_in DMs only */
export interface VttAwayPayload {
  tokens: { token_id: string; away: boolean; away_in?: string[] }[];
}

/** Who sees a token besides the DMs; a token is never hidden from whoever plays it (docs/vtt/lld-dnd.md) */
export type DndSeenBy = 'everyone' | 'players_of_it';

/** What a DM picks in "Who sees it": its layer and seen_by together */
export type DndVisibility = 'everyone' | 'players_of_it' | 'dms';

/** A token's layer and seen_by as "Who sees it" has them; the DM layer never hides a token from whoever plays it */
export function visibilityOf(token: { layer: string; data: DndTokenData }): DndVisibility {
  const played = !!(token.data.characterId || token.data.controllerCharacterId);
  if (token.layer === 'gm') return played ? 'players_of_it' : 'dms';
  return token.data.seenBy === 'players_of_it' ? 'players_of_it' : 'everyone';
}

/** What a viewer is told of a token not everyone sees; '' when everyone does */
export const VISIBILITY_WORDS: Readonly<Record<DndVisibility, string>> = {
  everyone: '',
  players_of_it: 'only its players see it',
  dms: 'hidden from players',
};

/** A marker the DM places by hand: a named token that isn't a character or a catalog monster */
export interface DndMarkerFields {
  name: string;
  disposition: DndDisposition;
  sizeCells: number;
  /** on the DM layer, hidden from players */
  hidden: boolean;
  /** a familiar's or summon's character, whose player may move it; null for the DM's alone */
  controllerCharacterId: string | null;
  /** where its top-left goes (a right-click "Marker here"); null: the nearest free spot to the middle */
  at: { x: number; y: number } | null;
}

/** A summon or familiar a character's player places: a marker that character controls */
export interface DndSummonFields {
  name: string;
  controllerCharacterId: string;
  sizeCells: number;
}

/** What a token tray item carries in a drag onto the table (VTT_DRAG_TYPE) */
export type DndTrayDrag =
  | { kind: 'character'; characterId: string }
  | ({ kind: 'monster' } & Omit<DndMonsterPlace, 'at'>)
  | { kind: 'saved'; savedMarkerId: string; count: number }
  | { kind: 'summon'; monsterId: string };

/** A creature size and its footprint in cells */
export const DND_TOKEN_SIZES: readonly { label: string; cells: number }[] = [
  { label: 'Tiny', cells: 0.5 },
  { label: 'Small or Medium', cells: 1 },
  { label: 'Large', cells: 2 },
  { label: 'Huge', cells: 3 },
  { label: 'Gargantuan', cells: 4 },
];

/** The table's URL: /dnd/vtt/:campaignId */
export const vttTableRoute = (campaignId: string): string[] => ['/', 'dnd', 'vtt', campaignId];
