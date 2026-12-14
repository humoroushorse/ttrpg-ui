import { Container, Graphics, SmoothGraphics, Sprite } from 'pixi.js';
import { Cell, VttArea, VttScene } from '@ttrpg-ui/shared/vtt/models';
import { VttCamera, cellId, cellsOf, runsContain } from '@ttrpg-ui/shared/vtt/util';
import { VTT_LAYER_Z, VttAreaHandle, VttCanvasContext, VttLayer } from '../canvas-api';
import { VttIcons } from '../render/icons';

/** The outline, in CSS pixels at any zoom */
const LINE_PX = 2;
const FILL_ALPHA = 0.12;
const HIGHLIGHT_ALPHA = 0.3;
const MUTED_ALPHA = 0.5;
/** An area's icon, as a share of its cell */
const ICON_SHARE = 0.6;

/**
 * Marked areas under the tokens (an arrival zone, a game's areas): a tinted fill and an outline around each, which
 * needn't be one piece, and an icon on the first cell of those that have one (a scene link's door). One Graphics,
 * redrawn only when the areas, the highlight, the scene's grid or the zoom change (the outline keeps its width on
 * screen); panning only moves the world.
 */
export class VttAreaLayer implements VttLayer, VttAreaHandle {
  private readonly container = new Container({ zIndex: VTT_LAYER_Z.effects, eventMode: 'none' });
  private readonly shapes: Graphics;
  private readonly icons = new Container();
  private areas: readonly VttArea[] = [];
  private highlighted: ReadonlySet<string> = new Set();
  private scene: VttScene | null = null;
  private scale = 1;

  constructor(
    private readonly ctx: VttCanvasContext,
    private readonly glyphs: VttIcons,
  ) {
    // without MSAA, SmoothGraphics antialiases the outline in its shader
    this.shapes = ctx.profile.antialias ? new Graphics() : new SmoothGraphics();
    this.container.addChild(this.shapes, this.icons);
  }

  attach(world: Container): void {
    world.addChild(this.container);
  }

  setScene(scene: VttScene | null): void {
    this.scene = scene;
    this.redraw();
  }

  setView(camera: VttCamera): void {
    if (camera.scale === this.scale) return;
    this.scale = camera.scale;
    if (this.areas.length) this.redraw();
  }

  setAreas(areas: readonly VttArea[]): void {
    if (areas === this.areas) return;
    this.areas = areas;
    this.redraw();
  }

  at(cell: Cell): VttArea[] {
    return this.areas.filter((area) => area.name && runsContain(area.runs, cell));
  }

  highlight(ids: readonly string[]): void {
    if (ids.length === this.highlighted.size && ids.every((id) => this.highlighted.has(id))) return;
    this.highlighted = new Set(ids);
    this.redraw();
  }

  /** The icon font arrived after the areas were drawn */
  relayout(): void {
    if (this.areas.some((area) => area.icon)) this.redraw();
  }

  destroy(): void {
    this.shapes.destroy({ context: true });
    // the glyphs' textures are VttIcons', shared with the tokens
    for (const icon of this.icons.removeChildren()) icon.destroy();
    this.container.destroy();
  }

  private redraw(): void {
    const shapes = this.shapes.clear();
    for (const icon of this.icons.removeChildren()) icon.destroy();
    const scene = this.scene;
    if (scene) {
      const { cellPx, gridOffset } = scene;
      const lineWidth = LINE_PX / this.scale;
      const left = (x: number) => gridOffset.x + x * cellPx;
      const top = (y: number) => gridOffset.y + y * cellPx;
      for (const area of this.areas) {
        const color = this.ctx.theme[area.tone];
        const alpha = area.muted ? MUTED_ALPHA : 1;
        const strong = area.selected || this.highlighted.has(area.id);
        const fill = (strong ? HIGHLIGHT_ALPHA : FILL_ALPHA) * alpha;
        for (const [y, from, to] of area.runs) shapes.rect(left(from), top(y), (to - from + 1) * cellPx, cellPx);
        shapes.fill({ color, alpha: fill });
        // the edges with no cell of the area beyond them; an area that's off, dashed (each edge drawn half)
        const cells = cellsOf(area.runs);
        const edge = (x1: number, y1: number, x2: number, y2: number) => {
          if (!area.muted) {
            shapes.moveTo(x1, y1).lineTo(x2, y2);
            return;
          }
          shapes.moveTo(x1, y1).lineTo(x1 + (x2 - x1) / 2, y1 + (y2 - y1) / 2);
        };
        for (const [y, from, to] of area.runs) {
          for (let x = from; x <= to; x++) {
            if (!cells.has(cellId(x, y - 1))) edge(left(x), top(y), left(x + 1), top(y));
            if (!cells.has(cellId(x, y + 1))) edge(left(x), top(y + 1), left(x + 1), top(y + 1));
            if (!cells.has(cellId(x - 1, y))) edge(left(x), top(y), left(x), top(y + 1));
            if (!cells.has(cellId(x + 1, y))) edge(left(x + 1), top(y), left(x + 1), top(y + 1));
          }
        }
        // the picked one's outline twice as wide, so it shows by more than its color
        shapes.stroke({ width: area.selected ? lineWidth * 2 : lineWidth, color, alpha });
        const first = area.runs[0];
        if (area.icon && first)
          this.drawIcon(area.icon, left(first[1]) + cellPx / 2, top(first[0]) + cellPx / 2, color, alpha);
      }
    }
    this.ctx.invalidate();
  }

  /** The glyph over a surface-colored outline of it, so it reads on any map; nothing until the font has loaded */
  private drawIcon(name: string, x: number, y: number, color: number, alpha: number): void {
    const glyph = this.glyphs.get(name);
    const outline = this.glyphs.outline(name);
    const size = (this.scene?.cellPx ?? 0) * ICON_SHARE;
    if (!glyph || !size) return;
    if (outline) {
      const border = new Sprite({ texture: outline, tint: this.ctx.theme.surface, anchor: 0.5, alpha });
      border.position.set(x, y);
      border.setSize(size);
      this.icons.addChild(border);
    }
    const icon = new Sprite({ texture: glyph, tint: color, anchor: 0.5, alpha });
    icon.position.set(x, y);
    icon.setSize(size);
    this.icons.addChild(icon);
  }
}
