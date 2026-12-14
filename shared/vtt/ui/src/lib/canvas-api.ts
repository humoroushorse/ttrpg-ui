import { InjectionToken } from '@angular/core';
import { Container, Renderer } from 'pixi.js';
import {
  Cell,
  VttArea,
  VttAreaMode,
  VttCellsPen,
  VttDragPath,
  VttGridDraft,
  VttMeasure,
  VttMeasureSettings,
  VttPoint,
  VttProfile,
  VttRect,
  VttRoute,
  VttScene,
  VttSelectMode,
  VttSize,
  VttSystem,
  VttToken,
  VttTokenMove,
  VttToolId,
} from '@ttrpg-ui/shared/vtt/models';
import { VttCamera, VttGridGeometry } from '@ttrpg-ui/shared/vtt/util';
import { VttAnimation } from './render/render-loop';
import { VttTheme } from './render/theme';

/**
 * Where each layer sits, bottom to top. Gaps leave room: walls, terrain, effects (spell areas), fog
 * and lighting go between these (VTT_ROADMAP.md 4.13), and a game's layers pick their own number.
 */
export const VTT_LAYER_Z = {
  map: 100,
  terrain: 150,
  grid: 200,
  effects: 300,
  tokens: 400,
  gm: 500,
  walls: 600,
  lighting: 650,
  fog: 700,
  measure: 880,
  preview: 900,
  pings: 950,
} as const;

/** What the canvas gives every layer and tool */
export interface VttCanvasContext {
  readonly renderer: Renderer;
  readonly theme: VttTheme;
  readonly profile: VttProfile;
  readonly system: VttSystem;
  /** This GPU's limit, in pixels on a side */
  readonly maxTextureSize: number;
  /** The font installed for labels (a BitmapText fontFamily) */
  readonly labelFont: string;
  scene(): VttScene | null;
  geometry(): VttGridGeometry | null;
  /** The difficult terrain's cells ("x,y"), which routes price higher */
  terrain(): ReadonlySet<string>;
  camera(): VttCamera;
  /** Draw a frame soon (nothing draws otherwise) */
  invalidate(): void;
  animate(step: VttAnimation): void;
  /** Something the viewer should know about (a map that can't load) */
  problem(text: string): void;
  /** The map image's own size once it's loaded; null without one */
  mapSize(size: VttSize | null): void;
}

/** One layer of the scene. Each adds its own containers to the world at its `VTT_LAYER_Z` */
export interface VttLayer {
  attach(world: Container): void;
  setScene?(scene: VttScene | null): void;
  setTokens?(tokens: ReadonlyMap<string, VttToken>): void;
  /** The camera moved or zoomed */
  setView?(camera: VttCamera): void;
  destroy(): void;
}

export interface VttLayerFactory {
  readonly id: string;
  create(ctx: VttCanvasContext): VttLayer;
}

/**
 * The icon font badge icons are drawn from, by its CSS family (VttBadge.icon names a glyph in it). The
 * page must load it. Default: Material Icons, which the apps load
 */
export const VTT_ICON_FONT = new InjectionToken<string>('VTT_ICON_FONT', { factory: () => 'Material Icons' });

/** Extra layers from a game (auras, initiative marks); multi provider on the game's route */
export const VTT_LAYERS = new InjectionToken<VttLayerFactory[]>('VTT_LAYERS');

/** A pointer, in every space a tool may want */
export interface VttToolPointer {
  /** CSS pixels in the canvas */
  screen: VttPoint;
  /** scene pixels */
  scene: VttPoint;
  /** cells, fractions kept */
  cells: Cell;
  /** the whole cell it's in */
  cell: Cell;
  shift: boolean;
  alt: boolean;
  /** Ctrl, or Cmd on macOS */
  mod: boolean;
  pointerType: string;
}

/** A tool: what pointer presses do while it's picked. Only one runs at a time */
export interface VttToolHandler {
  down(pointer: VttToolPointer): void;
  move(pointer: VttToolPointer): void;
  up(pointer: VttToolPointer): void;
  /** Escape, a second finger, another tool: drop what's in progress */
  cancel(): void;
  /** A right-click or S while dragging: a stop on the way (a measure's waypoint) */
  addStop?(pointer: VttToolPointer): void;
  /** Backspace while dragging: the last stop dropped; true when the tool took the key (the page then doesn't see it) */
  removeStop?(): boolean;
  /** The pointer moved with nothing pressed */
  hover?(pointer: VttToolPointer): void;
  /**
   * The wheel turned (deltaY in CSS pixels; Shift turns a mouse wheel's into deltaX, which comes here
   * too). True when the tool used it; otherwise it zooms
   */
  wheel?(pointer: VttToolPointer, deltaPx: number): boolean;
}

/** The token layer as tools see it */
export interface VttTokenHandle {
  tokenAt(cells: Cell): VttToken | null;
  /** Every token drawn (a path finds its way round them) */
  all(): VttToken[];
  /** The tokens whose center is in the box between two corners (cells) */
  tokensInBox(from: Cell, to: Cell): VttToken[];
  /** Whether the token is one of those selected */
  isSelected(tokenId: string): boolean;
  /** The tokens selected that are on the scene shown */
  selectedTokens(): VttToken[];
  /** Several move together when a selected one is dragged */
  startDrag(tokenIds: readonly string[]): void;
  dragTo(moves: readonly VttTokenMove[]): void;
  /** moved: keep them where they were dropped until the new positions come back in */
  endDrag(tokenIds: readonly string[], moved: boolean): void;
}

/** The area layer as tools see it */
export interface VttAreaHandle {
  /** The named areas covering a whole cell */
  at(cell: Cell): VttArea[];
  /** Drawn stronger while hovered */
  highlight(areaIds: readonly string[]): void;
}

/** What a preview shows besides its cells and line: each step's cost, a shape (scene pixels) */
export interface VttPreviewExtras {
  stepLabels?: readonly { cell: Cell; text: string }[];
  circle?: { center: VttPoint; radius: number };
  /** a closed outline (a cone, a square) */
  polygon?: readonly VttPoint[];
  /** where the label goes when there's no line to end it at */
  labelAt?: VttPoint;
  /** with stops on the way: each leg's length at its stop (scene pixels) */
  legLabels?: readonly { at: VttPoint; text: string }[];
  /** whole cells a move can't rightly take: red, with a cross */
  blocked?: readonly Cell[];
}

/** The preview layer as tools see it */
export interface VttPreviewHandle {
  /** The cells to highlight, the line (scene pixels), its label, and a shape or step costs */
  show(route: VttRoute, highlight: Cell[], line: VttPoint[], label: string, extras?: VttPreviewExtras): void;
  /** A box being drawn (scene pixels) and its label */
  showBox(box: VttRect, label: string): void;
  clear(): void;
}

/** The viewer's own measure as tools see it: drawn on its own layer, so it can stay while other tools preview */
export interface VttMeasureHandle {
  /** null: none */
  show(measure: VttMeasure | null): void;
  /** the measure tool picked, whether it stays, how shapes show */
  settings(): VttMeasureSettings;
}
/** The grid as tools see it: what's drawn, and a preview drawn without Angular until the page sets one */
export interface VttGridHandle {
  /** The grid drawn now (the scene's, or a tool's preview), with the page's pin */
  current(): VttGridDraft | null;
  /** Draws this grid (and its pin, when it has one) until the next scene or pin comes in */
  preview(draft: VttGridDraft): void;
}

/** A tool's way out: one of the canvas's outputs */
export interface VttToolEmit {
  /** One token, or several dragged together */
  move(moves: VttTokenMove[]): void;
  ping(at: Cell): void;
  select(tokenId: string | null): void;
  /** Several: a box, or Shift / Cmd (Ctrl) with a click */
  selectMany(tokenIds: string[], mode: VttSelectMode): void;
  /** The named areas under the pointer (none: it left them), and where, in CSS pixels in the canvas */
  areasHover(areaIds: string[], at: VttPoint | null): void;
  /** A token Option-clicked (Alt on Windows): the game shows its quick reference */
  quickLook(tokenId: string): void;
  /** The viewer's measure changed (null: gone); done: the drag ended, the measure kept or let go */
  measure(measure: VttMeasure | null, done: boolean): void;
  /** A game tool's own result (an area placed), passed out through `toolAction` */
  action(name: string, payload: unknown): void;
}

export interface VttToolContext extends VttCanvasContext {
  readonly tokens: VttTokenHandle;
  readonly areas: VttAreaHandle;
  readonly preview: VttPreviewHandle;
  readonly measure: VttMeasureHandle;
  /** a dragged token's path: straight, warning of what's in the way, or smart, round it */
  dragPath(): VttDragPath;
  /** the movement a token has left this turn, in the scene's units; null when the game doesn't count it */
  movementLeft(tokenId: string): number | null;
  /** how the cells tool draws: a brush, or a shape that marks or unmarks */
  cellsPen(): VttCellsPen;
  /** what the Areas tool's press does: pick an area, or slide one */
  areaMode(): VttAreaMode;
  readonly grid: VttGridHandle;
  readonly emit: VttToolEmit;
  panBy(dx: number, dy: number): void;
  setCursor(cursor: string): void;
}

export interface VttToolFactory {
  readonly id: VttToolId;
  create(ctx: VttToolContext): VttToolHandler;
}

/** Extra tools from a game (place a spell's area); multi provider on the game's route */
export const VTT_TOOLS = new InjectionToken<VttToolFactory[]>('VTT_TOOLS');

export interface VttToolAction {
  tool: VttToolId;
  name: string;
  payload: unknown;
}
