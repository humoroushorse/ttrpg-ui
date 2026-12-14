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
  /**
   * difficult: how many steps end on difficult terrain (each costs one step more in D&D), and onDifficult which
   * (one a step, the first step first)
   */
  | {
      kind: 'steps';
      cells: Cell[];
      straight: number;
      diagonal: number;
      difficult?: number;
      onDifficult?: readonly boolean[];
    }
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

export interface VttTokenMove {
  tokenId: string;
  cell: Cell;
  /** the drag's path, its top-left at each step from where it was (a grid's whole cells), for a game that counts it */
  path?: Cell[];
}
/** The most tokens one group move takes (go_dnd's tokens.move) */
export const VTT_MAX_GROUP_MOVE = 50;
/** What the core sends. A game sends its own commands through its own transport */
export type VttCommand =
  | {
      type: 'token.move';
      /** The same id on a retry, so the server applies it once */
      commandId: string;
      sceneId: string;
      tokenId: string;
      cell: Cell;
      /** the drag's path (VttTokenMove.path) */
      path?: Cell[];
    }
  /** Several at once (a group drag): all of them or none */
  | { type: 'tokens.move'; commandId: string; sceneId: string; moves: VttTokenMove[] }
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
  /** a game's own reason, which the game explains (a move past a creature's speed) */
  code?: string;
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
/** How a pick changes the selection: replaces it, adds to it, or flips each one */
export type VttSelectMode = 'replace' | 'add' | 'toggle';

/** A row's cells from one column to another, both included: [y, xFrom, xTo] */
export type VttCellRun = readonly [number, number, number];

/** An area's color: a tone, or the scene links' own (`--vtt-link`) */
export type VttAreaTone = VttTone | 'link';
/** Marked cells on the map (an arrival zone, a game's areas): runs per row, sorted and merged */
export interface VttArea {
  id: string;
  runs: readonly VttCellRun[];
  tone: VttAreaTone;
  /** a glyph of the icon font (VTT_ICON_FONT) in the middle of its first cell: a scene link's door */
  icon?: string;
  /** false: the Areas tool passes over it (a scene link is no area); hovering it still shows its text */
  pickable?: boolean;
  /** off (DMs only): faded, with a dashed outline */
  muted?: boolean;
  /** what hovering it says: its name, then its description */
  name?: string;
  description?: string | null;
  /** picked with the Areas tool: drawn stronger */
  selected?: boolean;
  /** the viewer may slide it with the Areas tool */
  canMove?: boolean;
}

/** What the Areas tool does with a press: pick an area (again: the next one under it), or drag one to slide it */
export type VttAreaMode = 'select' | 'move';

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
  /**
   * went: a token arrived somewhere else (through a scene link), its footprint `sizeCells` with its top-left at
   * `at`; `from` where it left, on this scene. Drawn as an arrow and a ring on it
   */
  kind?: 'ping' | 'went';
  from?: Cell;
  sizeCells?: number;
}

/** A game adds its own ids */
export type VttBuiltInTool = 'select' | 'measure' | 'areas' | 'ping' | 'pan' | 'grid-box' | 'grid-move' | 'cells-draw';
// the intersection keeps editor completion for the built-in names
export type VttToolId = VttBuiltInTool | (string & Record<never, never>);

/** A shape on the grid, in cells (fractions kept), from its origin toward the pointer */
export interface VttShape {
  kind: 'line' | 'circle' | 'cone' | 'square';
  from: Cell;
  to: Cell;
}

/**
 * How the cells tool draws: a brush (click, drag, Shift-drag a line; a stroke's first cell decides whether it marks
 * or unmarks) or a shape, which marks or unmarks every cell it covers (`mark`)
 */
export interface VttCellsPen {
  shape: 'brush' | VttShape['kind'];
  mark: boolean;
}

/**
 * Which cells a shape covers: those whose middle is inside it, those half inside, or those within its size counted
 * in moves from its start (the game's `VttSystem.shapeMoves`: D&D's 5-10-5), a cone's also inside its angle
 */
export type VttCoverRule = 'center' | 'half' | 'moves';
export const VTT_COVER_RULES: readonly VttCoverRule[] = ['center', 'half', 'moves'];
/** Where a shape snapped to the grid starts: a grid corner (D&D's rule) or the middle of a square */
export type VttShapeOrigin = 'corner' | 'middle';
export const VTT_SHAPE_ORIGINS: readonly VttShapeOrigin[] = ['corner', 'middle'];

/**
 * The measure tools: steps over squares (5-5-5), the same with difficult terrain, the cheapest path around what's in
 * the way, a straight ruler, and the shapes spells use
 */
export type VttMeasureKind = 'squares' | 'terrain' | 'path' | 'ruler' | 'circle' | 'cone' | 'square';

/** A measure as it's drawn and shared: what, and from where to where (cells) */
export interface VttMeasure {
  kind: VttMeasureKind;
  from: Cell;
  to: Cell;
  /** where it turns on the way, in order, as snapped as `to` (steps, a ruler, a path); shapes have none */
  stops?: Cell[];
  /**
   * A path's squares, from and to included, as whoever drew it found them (they may know of tokens others don't);
   * empty: there's no way there
   */
  via?: Cell[];
  /** a path's footprint in cells (a Large token's 2) */
  size?: number;
  /**
   * Squares a move can't rightly take, lit red: through an enemy's space, or ending in anyone's (as whoever drew it
   * found them). Shown, never refused: the DM may allow it
   */
  blocked?: Cell[];
  /** why, for the label: "through Goblin #2; ends on Mira" */
  warning?: string;
  /** a learning note: why it may pass a creature ("past Ogre: two sizes bigger") */
  note?: string;
}

/**
 * What a token is to a path going past it: open (cross it and stop on it), through (cross it, don't stop: an ally),
 * blocked (go around: an enemy)
 */
export type VttPassage = 'open' | 'through' | 'blocked';

/** Someone else's measure shown to everyone, with who drew it */
export interface VttSharedMeasure extends VttMeasure {
  userId: string;
  name: string;
  /** still being dragged (not kept yet) */
  live?: boolean;
}
