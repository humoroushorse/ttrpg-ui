/** The table without a game in it. A game's own data rides in `data` and `system` events, unread here */

/** A cell, counted from the scene's top-left. Whole numbers, except a token placed unsnapped */
export interface Cell {
  x: number;
  y: number;
}

/** A point in scene pixels: the map image's own pixels, before any zoom */
export interface VttPoint {
  x: number;
  y: number;
}

export type VttRole = 'gm' | 'player';
export type VttGridType = 'square' | 'none';
/** `gm`: game masters only */
export type VttTokenLayer = 'tokens' | 'gm';
/** Theme colors the canvas knows */
export type VttTone = 'primary' | 'info' | 'ok' | 'warn' | 'bad' | 'neutral';

/** One copy of the map image */
export interface VttBackgroundSource {
  url: string;
  /** MIME type, when known */
  type: string | null;
}

export interface VttScene {
  id: string;
  name: string;
  /** Copies of the map, best first; tried in order. Empty: a blank grid */
  background: VttBackgroundSource[];
  gridType: VttGridType;
  widthCells: number;
  heightCells: number;
  /** Map image pixels per cell; may be a fraction */
  cellPx: number;
  /** Where cell (0, 0) starts on the map image, in its pixels */
  gridOffset: VttPoint;
  /** What one cell is worth in gridUnits: 5 (ft), 1 (mi) */
  gridDistance: number;
  gridUnits: string;
  /** `#rrggbb` */
  gridColor: string;
  /** 0 to 1 */
  gridOpacity: number;
  /** The game's own; never read here */
  data?: unknown;
}

/** A token as this viewer may see it: the server already left out what they mustn't know */
export interface VttToken<TData = unknown> {
  id: string;
  sceneId: string;
  /** The label under it, as the game builds it for this viewer ("Goblin #3", "#3"); may be empty */
  name: string;
  imageUrl: string | null;
  /** Top-left corner */
  cell: Cell;
  /** Footprint in cells: 0.5, 1, 2, ... */
  sizeCells: number;
  layer: VttTokenLayer;
  canMove: boolean;
  /** The game's own; read by its VttSystem and panels */
  data: TData;
}

/** A bar (HP), a tile (a condition, "+2") or a corner icon (AC) */
export interface VttBadge {
  kind: 'bar' | 'icon' | 'text';
  /** a bar's amount; the number on an icon ('' for none); the text */
  value: string | number;
  max?: number;
  /** a bar's fill; a tile's background */
  tone?: VttTone;
  /** A glyph's name in VTT_ICON_FONT: an icon badge's, or on a bar (a lock) */
  icon?: string;
  /** A tile down the right side (default), or alone at the bottom-left corner */
  slot?: 'side' | 'corner';
  /** VttSystem.badgeGroups; none: always shown */
  group?: string;
}

export interface VttBadgeGroup {
  id: string;
  label: string;
}

export interface VttBadgeView {
  /** on every token, or only the selected one */
  mode: 'all' | 'selected';
  /** groups hidden on every token */
  hiddenGroups: readonly string[];
  /** per token, whatever the mode: always shown, or never */
  tokens: Readonly<Record<string, 'show' | 'hide'>>;
}

export interface VttTokenLook {
  /** null: none */
  ring: VttTone | null;
  badges: VttBadge[];
  /** Drawn faded (a character away in another scene) */
  dim: boolean;
  /** A wider ring around it: whose turn it is */
  emphasis?: VttTone | null;
  /** The eye-off mark, as the GM layer gets: not everyone sees it, or it's invisible */
  hiddenMark?: boolean;
}

/** On a grid, the cells crossed (ends included) and the straight and diagonal steps; gridless, its length */
export type VttRoute =
  | { kind: 'steps'; cells: Cell[]; straight: number; diagonal: number }
  | { kind: 'line'; waypoints: Cell[]; length: number };

export interface VttTableLoad<TData = unknown> {
  /** The viewer's id at the table, as events name them (`actorId`) */
  userId: string;
  role: VttRole;
  /** Game masters only; null for players */
  activeSceneId: string | null;
  /** Null when there's nothing to show yet (no scene is up) */
  scene: VttScene | null;
  tokens: VttToken<TData>[];
  /** The last event this load includes: stream from here */
  seq: number;
  /** Game masters only: members moved off the active scene */
  memberScenes?: { userId: string; sceneId: string }[];
  /** The game's own table state as of `seq` (initiative, ...), passed on untouched */
  system?: unknown;
}

/** What the core sends. A game sends its own commands through its own transport */
export type VttCommand =
  | {
      type: 'token.move';
      /** The same id on a retry, so the server applies it once */
      commandId: string;
      sceneId: string;
      tokenId: string;
      cell: Cell;
    }
  /** At a point in cells (fractions allowed); not saved */
  | { type: 'ping'; sceneId: string; at: Cell };

export interface VttCommandResult {
  /** The event's seq; null for a ping */
  seq: number | null;
}

interface VttEventBase {
  /** Order in the table's log; null for live events (pings) */
  seq: number | null;
  /** The scene it happened on; null for table-wide events */
  sceneId: string | null;
  actorId: string | null;
}

/** A viewer doesn't get every seq (the server leaves out what they mustn't see), so a jump isn't a gap */
export type VttEvent<TData = unknown> = VttEventBase &
  (
    | { type: 'token.added' | 'token.updated'; token: VttToken<TData> }
    | { type: 'token.moved'; tokenId: string; cell: Cell }
    | { type: 'token.removed'; tokenId: string }
    | { type: 'token.can_move'; changes: { tokenId: string; canMove: boolean }[] }
    | { type: 'scene.updated'; scene: VttScene }
    /** Everyone was sent to a scene (for players: the one they're on now) */
    | { type: 'scene.activated'; activeSceneId: string | null }
    | { type: 'scene.trashed'; sceneIds: string[] }
    /** Reset to its start: viewers on it load it again */
    | { type: 'scene.reset' }
    /** One member was moved to another scene (a split party); null: back to the active one */
    | { type: 'member.moved'; userId: string; toSceneId: string | null }
    | { type: 'ping'; at: Cell }
    /** Load the state again, then stream from its seq */
    | { type: 'reload'; reason: string }
    /** The game's own, passed on in seq order */
    | { type: 'system'; name: string; payload: unknown }
  );

export type VttSystemEvent = Extract<VttEvent, { type: 'system' }>;

/** A load's `system` state, then the `system` events after it; a load starts over */
export type VttSystemFeed = { type: 'load'; seq: number; system: unknown } | VttSystemEvent;

/** A failed load or command, as the transport reports it */
export interface VttError {
  /** HTTP status; 0 when the request never got an answer */
  status: number;
  message: string;
}

export function isVttError(value: unknown): value is VttError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as VttError).status === 'number' &&
    typeof (value as VttError).message === 'string'
  );
}

/** A grid being fitted to the map, shown in place of the scene's until it's saved or dropped */
export interface VttGridDraft {
  cellPx: number;
  gridOffset: VttPoint;
  /** A corner already on the map's: resizing keeps it in place. Not saved */
  pin?: VttPoint;
  /** Its size in squares when the GM drew its whole area; without it the grid covers the map */
  cells?: { x: number; y: number };
}

/** A rectangle in scene pixels */
export interface VttRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VttSize {
  width: number;
  height: number;
}

/** A rectangle of whole cells */
export interface VttCellRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A marked area the canvas draws over the grid: an arrival zone; later a spell's area */
export interface VttArea {
  id: string;
  rect: VttCellRect;
  tone: VttTone;
}

/** For something from the page dragged onto the canvas; the data comes back on the drop */
export const VTT_DRAG_TYPE = 'application/x-vtt-token+json';
const VTT_DRAG_SIZE_PREFIX = 'application/x-vtt-size-';

/** Carries the footprint: a drag's data can only be read on the drop, its types any time */
export function vttDragSizeType(sizeCells: number): string {
  return `${VTT_DRAG_SIZE_PREFIX}${sizeCells}`;
}

/** The footprint from a drag's types; null when it didn't say */
export function vttDragSize(types: readonly string[]): number | null {
  const type = types.find((t) => t.startsWith(VTT_DRAG_SIZE_PREFIX));
  const size = type ? Number(type.slice(VTT_DRAG_SIZE_PREFIX.length)) : NaN;
  return Number.isFinite(size) && size > 0 ? size : null;
}

/** Something from the page dropped on the canvas: its data, and where its top-left lands (snapped) */
export interface VttDrop {
  payload: string;
  cell: Cell;
  sizeCells: number;
}

/** A right-click on the canvas that didn't pan */
export interface VttContextMenu {
  /** the whole cell under the pointer */
  cell: Cell;
  /** the token there, if any */
  tokenId: string | null;
  /** where to open a menu, in page (client) pixels */
  client: VttPoint;
}

export interface VttPing {
  /** Increasing, so the canvas can tell new ones from ones it drew */
  id: number;
  sceneId: string;
  at: Cell;
  actorId: string;
  /** This viewer's own: drawn at once, and its echo from the stream skipped */
  own: boolean;
}

/** A game adds its own ids */
export type VttBuiltInTool = 'select' | 'measure' | 'ping' | 'pan' | 'grid-box' | 'grid-move' | 'cells-box';
// the intersection keeps editor completion for the built-in names
export type VttToolId = VttBuiltInTool | (string & Record<never, never>);
