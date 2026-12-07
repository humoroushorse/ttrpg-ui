import { Color, Container, Graphics, ImageSource, Texture, TilingSprite } from 'pixi.js';
import { VttGridDraft, VttGridType, VttPoint, VttRect, VttScene } from '@ttrpg-ui/shared/vtt/models';
import { VttCamera } from '@ttrpg-ui/shared/vtt/util';
import { VTT_LAYER_Z, VttCanvasContext, VttGridHandle, VttLayer } from '../canvas-api';
import { brightness } from '../render/theme';

/**
 * One repeating tile of a grid's lines, in white (tinted to the scene's grid color). A tile that spans
 * several cells (a hex grid's) is that many times `cellTexturePx` wide
 */
interface GridTile {
  canvas: HTMLCanvasElement;
}

/**
 * Draws a grid type's tile at `cellTexturePx` texture pixels per cell, with lines `line` whole texture
 * pixels wide; a hex grid adds its painter here
 */
const PAINTERS: Partial<Record<VttGridType, (cellTexturePx: number, line: number) => GridTile>> = {
  square: (cellTexturePx, line) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = cellTexturePx;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#fff';
      // each line straddles the cell's edge: `after` pixels inside this tile's top and left, `before`
      // inside the previous tile's bottom and right. Whole pixels, so a 1-pixel line stays crisp
      const { before, after } = split(line);
      ctx.fillRect(0, 0, cellTexturePx, after);
      ctx.fillRect(0, 0, after, cellTexturePx);
      if (before) {
        ctx.fillRect(0, cellTexturePx - before, cellTexturePx, before);
        ctx.fillRect(cellTexturePx - before, 0, before, cellTexturePx);
      }
    }
    return { canvas };
  },
};

/** A line's pixels on each side of the cell edge */
function split(line: number): { before: number; after: number } {
  const after = Math.ceil(line / 2);
  return { before: line - after, after };
}

/** Below this many screen pixels a cell, the lines would blur into a haze: the grid hides */
const MIN_CELL_PX = 6;
/**
 * How far apart (brightness, 0 to 1) a map-less grid's color and the background must be. Black on the
 * dark themes' surface is about 0.1; black on the light ones, or a light gray on the dark ones, about 0.9
 */
const MIN_GRID_CONTRAST = 0.4;
/** The pin's ring, in CSS pixels, the same at any zoom */
const PIN_RADIUS_PX = 7;
const PIN_LINE_PX = 2.5;

/**
 * The grid as one TilingSprite of one tile: one draw call for any map size. The tile is redrawn at
 * about one texture pixel per device pixel as the zoom changes (in powers of two), with lines of the
 * viewer's width in CSS pixels, so lines keep their width on screen instead of scaling with the map.
 * Moving or resizing the grid only moves and scales the sprite; the tile is redrawn only when its
 * pixels change.
 */
export class VttGridLayer implements VttLayer, VttGridHandle {
  private readonly container = new Container({ zIndex: VTT_LAYER_Z.grid, eventMode: 'none' });
  private sprite: TilingSprite | null = null;
  private scene: VttScene | null = null;
  /** a tool's preview, drawn instead of the scene's grid until the next scene comes in */
  private draft: VttGridDraft | null = null;
  /** while fitting: the corner the grid is pinned at, from the page or a tool's preview */
  private pin: VttPoint | null = null;
  /** while fitting: the area (the map) the grid covers whatever its offset, so its edges don't jump */
  private cover: VttRect | null = null;
  private readonly pinMark = new Graphics();
  private scale = 1;
  /** the viewer's line width, in CSS pixels */
  private linePx = 1;
  /** the tile drawn now: its grid type, texture pixels per cell, line width in texture pixels */
  private tile: { type: VttGridType; cellTexturePx: number; line: number } | null = null;

  constructor(private readonly ctx: VttCanvasContext) {}

  attach(world: Container): void {
    this.container.addChild(this.pinMark);
    world.addChild(this.container);
  }

  setScene(scene: VttScene | null): void {
    this.scene = scene;
    this.draft = null;
    this.redraw();
  }

  setView(camera: VttCamera): void {
    this.scale = camera.scale;
    this.redraw();
  }

  setLineWidth(cssPx: number): void {
    if (cssPx === this.linePx) return;
    this.linePx = cssPx;
    this.redraw();
  }

  current(): VttGridDraft | null {
    const grid = this.draft ?? (this.scene && { cellPx: this.scene.cellPx, gridOffset: { ...this.scene.gridOffset } });
    if (!grid) return null;
    return this.pin ? { ...grid, pin: this.pin } : grid;
  }

  preview(draft: VttGridDraft): void {
    this.draft = draft;
    if (draft.pin) this.pin = draft.pin;
    this.redraw();
  }

  setCover(cover: VttRect | null): void {
    const same =
      cover === this.cover ||
      (cover &&
        this.cover &&
        cover.x === this.cover.x &&
        cover.y === this.cover.y &&
        cover.width === this.cover.width &&
        cover.height === this.cover.height);
    if (same) return;
    this.cover = cover;
    this.redraw();
  }

  setPin(pin: VttPoint | null): void {
    if (pin === this.pin || (pin && this.pin && pin.x === this.pin.x && pin.y === this.pin.y)) return;
    this.pin = pin;
    this.redraw();
  }

  destroy(): void {
    this.sprite?.destroy({ texture: true, textureSource: true });
    this.pinMark.destroy({ context: true });
    this.container.destroy();
  }

  /**
   * Where the grid is drawn, in scene pixels. Its cells (the scene's, or a drawn area's), out past each
   * outer edge by the line's part on that side so the outer lines are as wide as the inner ones. While
   * fitting, clipped to the map, and without a drawn area, the whole map
   */
  private area(scene: VttScene, grid: VttGridDraft, lead: number, line: number): VttRect {
    const cellPx = grid.cellPx;
    const cover = this.cover;
    const cells = grid.cells ?? (cover ? null : { x: scene.widthCells, y: scene.heightCells });
    let left = cells ? grid.gridOffset.x - lead : -Infinity;
    let top = cells ? grid.gridOffset.y - lead : -Infinity;
    let right = cells ? grid.gridOffset.x + cells.x * cellPx + line - lead : Infinity;
    let bottom = cells ? grid.gridOffset.y + cells.y * cellPx + line - lead : Infinity;
    if (cover) {
      left = Math.max(left, cover.x);
      top = Math.max(top, cover.y);
      right = Math.min(right, cover.x + cover.width);
      bottom = Math.min(bottom, cover.y + cover.height);
    }
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  /**
   * The scene's grid color is the GM's, picked to show on its map. A scene without a map has the page's
   * background under it, which each viewer's theme sets: there the theme's text color is used when the
   * scene's wouldn't stand out (the default black on a dark theme)
   */
  private lineColor(scene: VttScene): number {
    const color = new Color(scene.gridColor).toNumber();
    if (scene.background.length > 0) return color;
    const { surface, onSurface } = this.ctx.theme;
    return Math.abs(brightness(color) - brightness(surface)) < MIN_GRID_CONTRAST ? onSurface : color;
  }

  /** A ring and a dot at the pin, kept the same size on screen */
  private drawPin(): void {
    const mark = this.pinMark.clear();
    const pin = this.pin;
    if (!pin) return;
    // scene pixels per CSS pixel
    const toScene = 1 / this.scale;
    const color = this.ctx.theme.primary;
    mark.circle(pin.x, pin.y, PIN_RADIUS_PX * toScene).stroke({ width: PIN_LINE_PX * toScene, color });
    mark.circle(pin.x, pin.y, PIN_LINE_PX * toScene).fill({ color });
  }

  private redraw(): void {
    this.drawPin();
    const scene = this.scene;
    const grid = this.current();
    const paint = scene ? PAINTERS[scene.gridType] : undefined;
    // CSS pixels a cell takes on screen
    const screenCell = grid ? grid.cellPx * this.scale : 0;
    if (!scene || !grid || !paint || screenCell < MIN_CELL_PX) {
      if (this.sprite?.visible) {
        this.sprite.visible = false;
        this.ctx.invalidate();
      }
      return;
    }
    const resolution = this.ctx.renderer.resolution;
    const cellTexturePx = Math.min(Math.max(2 ** Math.round(Math.log2(screenCell * resolution)), 8), 512);
    // CSS width × texture pixels per CSS pixel, whole; at least one, or the line fades out. Within one
    // power of two of zoom this changes a pixel or two at most, so the tile is redrawn a few times, not
    // on every wheel step
    const line = Math.max(1, Math.round((this.linePx * cellTexturePx) / screenCell));
    const tile = this.tile;
    if (
      !this.sprite ||
      !tile ||
      tile.type !== scene.gridType ||
      tile.cellTexturePx !== cellTexturePx ||
      tile.line !== line
    ) {
      const drawn = paint(cellTexturePx, line);
      const texture = new Texture({ source: new ImageSource({ resource: drawn.canvas, scaleMode: 'linear' }) });
      if (this.sprite) {
        const old = this.sprite.texture;
        this.sprite.texture = texture;
        old.destroy(true);
      } else {
        this.sprite = new TilingSprite({ texture });
        // under the pin
        this.container.addChildAt(this.sprite, 0);
      }
      this.tile = { type: scene.gridType, cellTexturePx, line };
    }
    const sprite = this.sprite;
    // scene pixels per texture pixel
    const toScene = grid.cellPx / cellTexturePx;
    sprite.tileScale.set(toScene, toScene);
    const area = this.area(scene, grid, split(line).before * toScene, line * toScene);
    if (area.width <= 0 || area.height <= 0) {
      sprite.visible = false;
      this.ctx.invalidate();
      return;
    }
    sprite.position.set(area.x, area.y);
    sprite.setSize(area.width, area.height);
    // a line on every multiple of the cell from the grid's origin, wherever the drawn area starts
    const phase = (origin: number, start: number) => (((origin - start) % grid.cellPx) + grid.cellPx) % grid.cellPx;
    sprite.tilePosition.set(phase(grid.gridOffset.x, area.x), phase(grid.gridOffset.y, area.y));
    sprite.tint = this.lineColor(scene);
    sprite.alpha = scene.gridOpacity;
    sprite.visible = true;
    this.ctx.invalidate();
  }
}
