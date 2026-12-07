import { InjectionToken } from '@angular/core';
import { Container, Renderer } from 'pixi.js';
import {
  Cell,
  VttGridDraft,
  VttPoint,
  VttProfile,
  VttRect,
  VttRoute,
  VttScene,
  VttSize,
  VttSystem,
  VttToken,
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
  startDrag(tokenId: string): void;
  dragTo(tokenId: string, cell: Cell): void;
  /** moved: keep it where it was dropped until the new position comes back in */
  endDrag(tokenId: string, moved: boolean): void;
}

/** The preview layer as tools see it */
export interface VttPreviewHandle {
  /** The cells to highlight, the line (scene pixels), and its label */
  show(route: VttRoute, highlight: Cell[], line: VttPoint[], label: string): void;
  /** A box being drawn (scene pixels) and its label */
  showBox(box: VttRect, label: string): void;
  clear(): void;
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
  move(tokenId: string, cell: Cell): void;
  ping(at: Cell): void;
  select(tokenId: string | null): void;
  /** A token Option-clicked (Alt on Windows): the game shows its quick reference */
  quickLook(tokenId: string): void;
  /** A game tool's own result (an area placed), passed out through `toolAction` */
  action(name: string, payload: unknown): void;
}

export interface VttToolContext extends VttCanvasContext {
  readonly tokens: VttTokenHandle;
  readonly preview: VttPreviewHandle;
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
