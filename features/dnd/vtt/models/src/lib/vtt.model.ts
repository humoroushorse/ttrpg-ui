import { DndCastMark } from './cast.model';
import { DndSummonPlace, DndTokenChange } from './summon.model';
import type {
  DndCombatantChange,
  DndDeadlineAt,
  DndRollMode,
  DndTokenCombat,
  VttEffectDeadlineSchema,
  VttEncounterSchema,
} from './encounter.model';
import type { DndMonsterHitPoints, DndMonsterPlace } from './monster.model';
import type { DndAreaFields, DndDrawnAreaKind, VttAreaSchema } from './area.model';
import type { DndLinkAdd, DndLinkChange, DndLinkGo, VttSceneLink } from './link.model';
import type { VttViewingSchema } from './player-view.model';
import type { DndPlaySettings, DndShare, VttClockSchema } from './dice.model';
import type { VttSharedMeasureSchema } from './measure.model';
import type { VttItemUseSchema } from './items.model';
import type { DndTurnCommand, VttActiveSpellSchema } from './spells.model';
import type { VttTokenHealthSchema } from './play.model';
import type { VttCellRun, VttMeasure } from '@ttrpg-ui/shared/vtt/models';
import type { DndDiceRollCommand, DndSheetRollCommand } from './roll-commands.model';

export * from './encounter.model';
export * from './saved-marker.model';
export * from './play.model';

/** go_dnd's tabletop API (ttrpg-api/go_dnd/api/openapi/src/tabletop.yaml) */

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
}

export const DND_TABLE_SETTINGS_DEFAULT: VttTableSettingsSchema = {
  arrival: 'dm',
  summons: 'dms',
  summons_per_character: 8,
  marker_health: 'cue',
  spell_areas: 'dms',
  cast_without_slot: 'players',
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

export type DndEffectKind = 'condition' | 'spell' | 'custom';
export type DndPolarity = 'good' | 'bad' | 'neutral';
/** Who sees an effect: everyone; the character's player (a marker's controller) and the DMs; the DMs */
export type DndEffectVisibility = 'all' | 'owner' | 'dms';
export type DndDurationUnit = 'rounds' | 'minutes' | 'hours' | 'days';
export const DND_DURATION_UNITS: readonly DndDurationUnit[] = ['rounds', 'minutes', 'hours', 'days'];

/**
 * An effect's short label on its tile, until spells have symbols (a condition shows its icon instead):
 * "Faerie Fire" → FF, "Bless" → Bl
 */
export function effectLabel(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  const word = words[0] ?? '?';
  return word.charAt(0).toUpperCase() + word.charAt(1).toLowerCase();
}

/** A condition, a spell's effect, a curse: anything the table tracks on a character or a marker */
export interface VttEffectSchema {
  id: string;
  name: string;
  kind: DndEffectKind;
  /** a condition's code */
  condition?: DndCondition;
  polarity: DndPolarity;
  /** shown first on the token */
  key?: boolean;
  /** held up by its source's concentration */
  concentration?: boolean;
  source_character_id?: string;
  /** a spell effect's catalog spell: its effect atoms change the bearer's rolls (Bless), and what it had picked */
  spell_id?: string;
  choice?: string;
  duration?: { amount: number; unit: DndDurationUnit };
  deadline?: VttEffectDeadlineSchema;
  visibility: DndEffectVisibility;
  added_by: string;
  added_at: string;
}

/** What a play command changes: a character (the same in every scene), or a marker on the scene */
export type DndPlayTarget = { character_id: string } | { token_id: string };

/** health.update; left out: unchanged */
export interface DndHealthChange {
  damage?: number;
  heal?: number;
  /** null: full */
  hp_current?: number | null;
  hp_temp?: number;
  /** a marker's */
  hp_max?: number | null;
  /** a marker's */
  armor_class?: number | null;
  exhaustion?: number;
  death_successes?: number;
  death_failures?: number;
}

/** effect.add's effect */
export interface DndEffectFields {
  effect_kind: DndEffectKind;
  /** a condition's code */
  condition?: DndCondition;
  /** a spell's or a custom effect's */
  name?: string;
  polarity: DndPolarity;
  key: boolean;
  concentration: boolean;
  /** the caster */
  source_character_id: string | null;
  /** a spell effect's catalog spell, so its rules apply (Bless's 1d4); left out, it only shows */
  spell_id?: string | null;
  /** what the spell's rules ask to pick (Guidance 2024: a skill code) */
  choice?: string;
  duration_amount: number | null;
  duration_unit: DndDurationUnit;
  visibility: DndEffectVisibility;
  ends_at?: DndDeadlineAt;
  ends_on_combatant_id?: string;
}

/** A player a DM moved off the active scene, and where to */
export interface VttMemberSceneSchema {
  user_id: string;
  scene_id: string;
}

export interface VttStateSchema {
  /** the caller's dnd.user id, as events name them */
  user_id: string;
  role: DndVttRole;
  /** stream from here */
  seq: number;
  /** DMs only */
  active_scene_id?: string | null;
  /** null when there's nothing to show yet */
  scene: VttSceneSchema | null;
  tokens: VttTokenSchema[];
  /** the scene's shared measures the caller may see, one a user */
  measures?: VttSharedMeasureSchema[];
  /** the campaign's play settings: who rolls the game's dice, its parts of the day */
  play?: DndPlaySettings;
  /** the campaign's time in its world */
  clock?: VttClockSchema;
  /** the scene's areas the caller may see */
  areas?: VttAreaSchema[];
  /** the campaign's active spells of characters the caller sees in full */
  active_spells?: VttActiveSpellSchema[];
  /** the scene's links the caller may see; a player gets only their ends on this scene */
  links?: VttSceneLink[];
  /** DMs only */
  members?: VttMemberSceneSchema[];
  settings: VttTableSettingsSchema;
  encounter?: VttEncounterSchema | null;
  /** players: fights on other scenes they play a combatant in, followed from here */
  fights_elsewhere?: VttEncounterSchema[];
  /** DMs only */
  curtain?: VttCurtainSchema;
  /** a player behind the DM's curtain: no scene, tokens or encounter */
  curtained?: boolean;
  /** behind the curtain: the characters the caller may change, shown as cards */
  character_ids?: string[];
  /** player view: whom a DM is seeing it as (user_id and role are theirs) */
  viewing?: VttViewingSchema;
}

/** The DM's curtain: down for every player but those it's lifted for; curtain.changed's payload (DMs) */
export interface VttCurtainSchema {
  down: boolean;
  /** only while it's down */
  lifted_user_ids?: string[];
}

interface CommandBase {
  /** left out only on a change to a character, made on the caller's scene (behind the curtain they don't know it) */
  scene_id?: string;
  /** the same on a retry, so it's applied once */
  command_id?: string;
}

export type VttCommandBody =
  /** path: the footprint's top-left at each step, the start first; request_id: a DM allowing a move.request */
  | (CommandBase & {
      type: 'token.move';
      token_id: string;
      x: number;
      y: number;
      path?: number[][];
      request_id?: string;
    })
  | (CommandBase & { type: 'tokens.move'; moves: { token_id: string; x: number; y: number; path?: number[][] }[] })
  | (CommandBase & DndAreaFields & { type: 'area.add'; area_kind: DndDrawnAreaKind; name: string; cells: VttCellRun[] })
  | (CommandBase & DndAreaFields & { type: 'area.update'; area_id: string })
  | (CommandBase & { type: 'area.remove'; area_id: string })
  | (CommandBase & DndLinkAdd & { type: 'link.add' })
  | (CommandBase & DndLinkChange & { type: 'link.update'; link_id: string })
  | (CommandBase & { type: 'link.remove'; link_id: string })
  | (CommandBase & DndLinkGo & { type: 'link.go' })
  | (CommandBase & { type: 'measure.show'; measure: VttMeasure; audience?: Exclude<DndShare, 'self'> })
  /** user_id: a DM's pick of anyone's; default the caller's */
  | (CommandBase & { type: 'measure.clear'; user_id?: string })
  /** live, never kept; null: the drag ended without keeping one */
  | (CommandBase & { type: 'measure.drag'; measure: VttMeasure | null; audience?: Exclude<DndShare, 'self'> })
  | (CommandBase & {
      type: 'token.add';
      kind: DndTokenKind;
      /** a character token */
      character_id?: string;
      /** a marker's name */
      name?: string;
      /** a marker's controlling character (a familiar, a summon): its owner and editors may move it */
      controller_character_id?: string | null;
      disposition?: DndDisposition;
      size_cells?: number;
      layer?: DndVttLayer;
      image_url?: string | null;
      x: number;
      y: number;
    })
  | (CommandBase & { type: 'token.update'; token_id: string } & Partial<DndTokenChange>)
  | (CommandBase & { type: 'token.remove'; token_id: string })
  /** every character without a token on the scene gets one in its arrival zone (DMs) */
  | (CommandBase & { type: 'party.place' })
  /** count of a saved marker, as monster.place places a monster's; hostile ones are numbered (DMs) */
  | (CommandBase & { type: 'saved_marker.place'; saved_marker_id: string; count: number; x: number; y: number })
  | (CommandBase & DndSummonPlace & { type: 'summon.place' })
  /** count of an SRD monster, the first at x, y and the rest in the nearest free cells (DMs) */
  | (CommandBase & {
      type: 'monster.place';
      monster_id: string;
      count: number;
      hit_points: DndMonsterHitPoints;
      layer: DndVttLayer;
      /** false only where the server allows it (TABLE_ALLOW_NON_SRD, development) */
      srd_only: boolean;
      x: number;
      y: number;
    })
  | (CommandBase & DndPlayTarget & DndHealthChange & { type: 'health.update' })
  | (CommandBase & DndPlayTarget & { type: 'health.undo' })
  | (CommandBase & DndPlayTarget & DndEffectFields & { type: 'effect.add' })
  | (CommandBase & DndPlayTarget & { type: 'effect.remove'; effect_id: string })
  | (CommandBase & { type: 'concentration.drop'; character_id: string })
  | (CommandBase & { type: 'encounter.start'; token_ids?: string[]; roll_markers?: boolean })
  | (CommandBase & { type: 'encounter.end' })
  | (CommandBase & {
      type: 'combatant.add';
      token_id: string;
      roll?: boolean;
      mode?: DndRollMode;
      initiative_bonus?: number;
    })
  | (CommandBase & { type: 'combatant.remove'; combatant_id: string })
  /** rolled: the d20s rolled at the table (play.dice players), for one combatant */
  | (CommandBase & { type: 'initiative.roll'; combatant_ids: string[]; mode?: DndRollMode; rolled?: number[] })
  | (CommandBase & DndDiceRollCommand)
  | (CommandBase & DndSheetRollCommand)
  /** DMs; what's left out stays */
  | (CommandBase & { type: 'clock.set'; day?: number; minute?: number; exact?: boolean })
  | (CommandBase & { type: 'clock.next' })
  | (CommandBase & { type: 'initiative.sort' })
  | (CommandBase & DndCombatantChange & { type: 'combatant.update'; combatant_id: string })
  /** from: the turn_seq this tab saw */
  | (CommandBase & { type: 'turn.next' | 'turn.previous'; from: number })
  | (CommandBase & DndTurnCommand)
  | { type: 'ping'; scene_id: string; x: number; y: number };

export interface VttCommandResultSchema {
  /** null for a ping */
  seq: number | null;
  /** for token.add and token.update */
  token?: VttTokenSchema;
  /** for monster.place */
  tokens?: VttTokenSchema[];
  /** what the rules warn about, done anyway ("Action already used this turn") */
  warnings?: string[];
  item?: VttItemUseSchema;
}

/** The event types the stream sends (`event:` lines) */
export const VTT_EVENT_TYPES = [
  'scene.created',
  'scene.updated',
  'scene.trashed',
  'scene.restored',
  'scene.activated',
  'scene.start_saved',
  'scene.reset',
  'table.updated',
  'curtain.changed',
  'member.moved',
  'member.updated',
  'member.left',
  'token.added',
  'token.updated',
  'token.moved',
  'token.removed',
  'token.went',
  'token.can_move',
  'token.away',
  'area.added',
  'area.updated',
  'area.removed',
  'area.entered',
  'link.added',
  'link.updated',
  'link.removed',
  'measure.shown',
  'measure.cleared',
  'measure.dragged',
  'play.updated',
  'clock.changed',
  'items.changed',
  'items.recharged',
  'character.updated',
  'encounter.started',
  'encounter.updated',
  'encounter.turned',
  'encounter.ended',
  'combatant.down',
  'spell.started',
  'spell.updated',
  'spell.ended',
  'spell.instant',
  'move.requested',
  'move.refused',
  'campaign.deleted',
  'ping',
  'reload',
] as const;
export type VttEventType = (typeof VTT_EVENT_TYPES)[number];

export interface VttEventSchema {
  /** absent or 0 for pings and reload */
  seq?: number;
  type: VttEventType;
  scene_id?: string | null;
  actor_id?: string | null;
  created_at?: string;
  payload: unknown;
}

export interface VttTokenPayload {
  token: VttTokenSchema;
}
export interface VttMovePayload {
  token_id: string;
  x: number;
  y: number;
  /** a DM's move allowing a player's move.request */
  request_id?: string;
}
export interface VttRemovePayload {
  token_id: string;
}
export interface VttCanMovePayload {
  tokens: { token_id: string; can_move: boolean }[];
}
export interface VttScenePayload {
  scene: VttSceneSchema;
}
export interface VttTrashPayload {
  scene_ids: string[];
}
export interface VttCharacterUpdatedPayload {
  character_id: string;
  health: VttTokenHealthSchema;
}
export interface VttTableUpdatedPayload {
  settings: VttTableSettingsSchema;
}
/** DMs only */
export interface VttStartSavedPayload {
  start_saved_at: string;
  /** how many tokens the start holds */
  tokens: number;
}
export interface VttActivatedPayload {
  /** for DMs the new active scene; for players the one they're on now */
  scene_id: string | null;
}
export interface VttMemberMovedPayload {
  user_id: string;
  /** null: back to the active scene */
  scene_id: string | null;
}
export interface VttPingPayload {
  x: number;
  y: number;
  user_id: string;
}
export interface VttReloadPayload {
  reason: string;
}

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
