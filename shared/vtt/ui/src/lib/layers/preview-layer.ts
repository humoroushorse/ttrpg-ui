import { BitmapText, Container, Graphics, SmoothGraphics, Sprite, Texture } from 'pixi.js';
import { Cell, VttPoint, VttRect, VttRoute } from '@ttrpg-ui/shared/vtt/models';
import { VttCamera } from '@ttrpg-ui/shared/vtt/util';
import { VTT_LAYER_Z, VttCanvasContext, VttLayer, VttPreviewExtras, VttPreviewHandle } from '../canvas-api';

/** Screen sizes, kept the same at any zoom */
const LINE_PX = 3;
const LABEL_PX = 18;
const STEP_LABEL_PX = 13;

/**
 * A drag's path or a measure: highlighted cells (pooled white sprites, tinted, so they batch into one
 * draw call), a line or a shape (a circle, a cone's outline), each step's cost, and the distance label. Redrawn
 * only when the route changes.
 */
export class VttPreviewLayer implements VttLayer, VttPreviewHandle {
  private readonly container: Container;
  private readonly cells = new Container();
  private readonly pool: Sprite[] = [];
  private readonly blockedPool: Sprite[] = [];
  private readonly line: Graphics;
  private readonly label: BitmapText;
  private readonly stepLabels = new Container();
  private readonly stepPool: BitmapText[] = [];
  private readonly legLabels = new Container();
  private readonly legPool: BitmapText[] = [];
  private points: VttPoint[] = [];
  private extras: VttPreviewExtras = {};
  /** a box being drawn, instead of a line */
  private box: VttRect | null = null;
  private scale = 1;

  /** the drawing's color: the theme's primary, or another person's measure's */
  private readonly tint: number;

  /** zIndex: the measure layer draws the same way, below; tint: its color (default the theme's primary) */
  constructor(
    private readonly ctx: VttCanvasContext,
    zIndex: number = VTT_LAYER_Z.preview,
    tint?: number,
  ) {
    this.tint = tint ?? ctx.theme.primary;
    this.container = new Container({ zIndex, eventMode: 'none' });
    // without MSAA, SmoothGraphics antialiases the line in its shader
    this.line = ctx.profile.antialias ? new Graphics() : new SmoothGraphics();
    this.label = new BitmapText({ text: '', style: { fontFamily: ctx.labelFont, fontSize: LABEL_PX } });
    this.label.anchor.set(0, 1);
    this.container.addChild(this.cells, this.line, this.stepLabels, this.legLabels, this.label);
    this.container.visible = false;
  }

  attach(world: Container): void {
    world.addChild(this.container);
  }

  setView(camera: VttCamera): void {
    this.scale = camera.scale;
    if (this.container.visible) this.drawLine();
  }

  show(_route: VttRoute, highlight: Cell[], line: VttPoint[], label: string, extras: VttPreviewExtras = {}): void {
    const scene = this.ctx.scene();
    if (!scene) return;
    this.fill(this.pool, highlight, this.tint, 0.25);
    // over the highlight: a red cell is still on the way
    this.fill(this.blockedPool, extras.blocked ?? [], this.ctx.theme.bad, 0.4);
    this.points = line;
    this.extras = extras;
    this.box = null;
    this.label.text = label;
    this.container.visible = true;
    this.drawLine();
    this.ctx.invalidate();
  }

  showBox(box: VttRect, label: string): void {
    for (const sprite of this.pool) sprite.visible = false;
    for (const sprite of this.blockedPool) sprite.visible = false;
    this.extras = {};
    this.box = box;
    this.points = [];
    this.label.text = label;
    this.container.visible = true;
    this.drawLine();
    this.ctx.invalidate();
  }

  clear(): void {
    if (!this.container.visible) return;
    this.container.visible = false;
    this.ctx.invalidate();
  }

  destroy(): void {
    // context: the line's own GraphicsContext, which an options object otherwise leaves alive
    this.container.destroy({ children: true, context: true });
  }

  private drawLine(): void {
    const width = LINE_PX / this.scale;
    const line = this.line.clear();
    this.drawStepLabels();
    this.drawLegLabels();
    this.drawCrosses(width);
    const { circle, polygon } = this.extras;
    if (circle) line.circle(circle.center.x, circle.center.y, circle.radius);
    else if (polygon?.length) line.poly(polygon.flatMap((p) => [p.x, p.y]));
    if (circle || polygon?.length) {
      line.fill({ color: this.tint, alpha: 0.12 });
      line.stroke({ width, color: this.tint, alpha: 0.9 });
      line.beginPath();
    }
    const box = this.box;
    if (box) {
      line.rect(box.x, box.y, box.width, box.height);
      line.fill({ color: this.tint, alpha: 0.12 });
      line.stroke({ width, color: this.tint, alpha: 0.9 });
      this.label.position.set(box.x + box.width + 12 / this.scale, box.y + box.height);
      this.label.scale.set(1 / this.scale);
      return;
    }
    const [first, ...rest] = this.points;
    if (first) {
      line.moveTo(first.x, first.y);
      for (const p of rest) line.lineTo(p.x, p.y);
      line.stroke({ width, color: this.tint, alpha: 0.9, cap: 'round', join: 'round' });
      // a fresh path, so the fill below takes only the dots, not the line as a polygon
      line.beginPath();
      for (const p of [first, ...rest]) line.circle(p.x, p.y, width * 1.5);
      line.fill({ color: this.tint });
    }
    const end = this.points.at(-1) ?? this.extras.labelAt;
    if (end) this.label.position.set(end.x + 12 / this.scale, end.y - 12 / this.scale);
    this.label.scale.set(1 / this.scale);
  }

  /** cells as tinted squares, from a pool of white sprites that batch into one draw call */
  private fill(pool: Sprite[], cells: readonly Cell[], tint: number, alpha: number): void {
    const scene = this.ctx.scene();
    if (!scene) return;
    const { cellPx, gridOffset } = scene;
    // square cells for now; a hex grid's highlight is a hex texture
    for (let i = 0; i < cells.length; i++) {
      let sprite = pool[i];
      if (!sprite) {
        sprite = new Sprite({ texture: Texture.WHITE });
        pool.push(sprite);
        this.cells.addChild(sprite);
      }
      sprite.tint = tint;
      sprite.alpha = alpha;
      sprite.visible = true;
      sprite.position.set(gridOffset.x + cells[i].x * cellPx, gridOffset.y + cells[i].y * cellPx);
      sprite.setSize(cellPx, cellPx);
    }
    for (let i = cells.length; i < pool.length; i++) pool[i].visible = false;
  }

  /** a cross on each blocked cell, so red isn't the only sign */
  private drawCrosses(width: number): void {
    const scene = this.ctx.scene();
    const cells = (scene && this.extras.blocked) || [];
    if (!scene || !cells.length) return;
    const { cellPx, gridOffset } = scene;
    const inset = cellPx * 0.25;
    for (const cell of cells) {
      const x = gridOffset.x + cell.x * cellPx;
      const y = gridOffset.y + cell.y * cellPx;
      this.line.moveTo(x + inset, y + inset).lineTo(x + cellPx - inset, y + cellPx - inset);
      this.line.moveTo(x + cellPx - inset, y + inset).lineTo(x + inset, y + cellPx - inset);
    }
    this.line.stroke({ width, color: this.ctx.theme.bad, alpha: 0.95, cap: 'round' });
    this.line.beginPath();
  }

  /** each leg's length beside the stop it ends at, as the total is beside the end */
  private drawLegLabels(): void {
    const labels = this.extras.legLabels ?? [];
    for (let i = 0; i < labels.length; i++) {
      let text = this.legPool[i];
      if (!text) {
        text = new BitmapText({ text: '', style: { fontFamily: this.ctx.labelFont, fontSize: STEP_LABEL_PX } });
        text.anchor.set(0, 1);
        this.legPool.push(text);
        this.legLabels.addChild(text);
      }
      const { at, text: value } = labels[i];
      text.visible = true;
      text.text = value;
      text.scale.set(1 / this.scale);
      text.position.set(at.x + 10 / this.scale, at.y - 10 / this.scale);
    }
    for (let i = labels.length; i < this.legPool.length; i++) this.legPool[i].visible = false;
  }

  /** each step's cost, small, in the middle of its cell, the same size at any zoom */
  private drawStepLabels(): void {
    const scene = this.ctx.scene();
    const labels = (scene && this.extras.stepLabels) || [];
    for (let i = 0; i < labels.length; i++) {
      let text = this.stepPool[i];
      if (!text) {
        text = new BitmapText({ text: '', style: { fontFamily: this.ctx.labelFont, fontSize: STEP_LABEL_PX } });
        text.anchor.set(0.5);
        this.stepPool.push(text);
        this.stepLabels.addChild(text);
      }
      const { cell, text: value } = labels[i];
      text.visible = true;
      text.text = value;
      text.scale.set(1 / this.scale);
      text.position.set(
        scene!.gridOffset.x + (cell.x + 0.5) * scene!.cellPx,
        scene!.gridOffset.y + (cell.y + 0.5) * scene!.cellPx,
      );
    }
    for (let i = labels.length; i < this.stepPool.length; i++) this.stepPool[i].visible = false;
  }
}
