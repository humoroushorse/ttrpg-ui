import { BitmapText, Container, Graphics, SmoothGraphics, Sprite, Texture } from 'pixi.js';
import { Cell, VttPoint, VttRect, VttRoute } from '@ttrpg-ui/shared/vtt/models';
import { VttCamera } from '@ttrpg-ui/shared/vtt/util';
import { VTT_LAYER_Z, VttCanvasContext, VttLayer, VttPreviewHandle } from '../canvas-api';

/** Screen sizes, kept the same at any zoom */
const LINE_PX = 3;
const LABEL_PX = 18;

/**
 * A drag's path or a measure: highlighted cells (pooled white sprites, tinted, so they batch into one
 * draw call), a line, and its distance label. Redrawn only when the route changes.
 */
export class VttPreviewLayer implements VttLayer, VttPreviewHandle {
  private readonly container = new Container({ zIndex: VTT_LAYER_Z.preview, eventMode: 'none' });
  private readonly cells = new Container();
  private readonly pool: Sprite[] = [];
  private readonly line: Graphics;
  private readonly label: BitmapText;
  private points: VttPoint[] = [];
  /** a box being drawn, instead of a line */
  private box: VttRect | null = null;
  private scale = 1;

  constructor(private readonly ctx: VttCanvasContext) {
    // without MSAA, SmoothGraphics antialiases the line in its shader
    this.line = ctx.profile.antialias ? new Graphics() : new SmoothGraphics();
    this.label = new BitmapText({ text: '', style: { fontFamily: ctx.labelFont, fontSize: LABEL_PX } });
    this.label.anchor.set(0, 1);
    this.container.addChild(this.cells, this.line, this.label);
    this.container.visible = false;
  }

  attach(world: Container): void {
    world.addChild(this.container);
  }

  setView(camera: VttCamera): void {
    this.scale = camera.scale;
    if (this.container.visible) this.drawLine();
  }

  show(_route: VttRoute, highlight: Cell[], line: VttPoint[], label: string): void {
    const scene = this.ctx.scene();
    if (!scene) return;
    const { cellPx, gridOffset } = scene;
    // square cells for now; a hex grid's highlight is a hex texture
    for (let i = 0; i < highlight.length; i++) {
      let sprite = this.pool[i];
      if (!sprite) {
        sprite = new Sprite({ texture: Texture.WHITE, tint: this.ctx.theme.primary, alpha: 0.25 });
        this.pool.push(sprite);
        this.cells.addChild(sprite);
      }
      sprite.visible = true;
      sprite.position.set(gridOffset.x + highlight[i].x * cellPx, gridOffset.y + highlight[i].y * cellPx);
      sprite.setSize(cellPx, cellPx);
    }
    for (let i = highlight.length; i < this.pool.length; i++) this.pool[i].visible = false;
    this.points = line;
    this.box = null;
    this.label.text = label;
    this.container.visible = true;
    this.drawLine();
    this.ctx.invalidate();
  }

  showBox(box: VttRect, label: string): void {
    for (const sprite of this.pool) sprite.visible = false;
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
    const box = this.box;
    if (box) {
      line.rect(box.x, box.y, box.width, box.height);
      line.fill({ color: this.ctx.theme.primary, alpha: 0.12 });
      line.stroke({ width, color: this.ctx.theme.primary, alpha: 0.9 });
      this.label.position.set(box.x + box.width + 12 / this.scale, box.y + box.height);
      this.label.scale.set(1 / this.scale);
      return;
    }
    const [first, ...rest] = this.points;
    if (first) {
      line.moveTo(first.x, first.y);
      for (const p of rest) line.lineTo(p.x, p.y);
      line.stroke({ width, color: this.ctx.theme.primary, alpha: 0.9, cap: 'round', join: 'round' });
      // a fresh path, so the fill below takes only the dots, not the line as a polygon
      line.beginPath();
      for (const p of [first, ...rest]) line.circle(p.x, p.y, width * 1.5);
      line.fill({ color: this.ctx.theme.primary });
      const end = this.points[this.points.length - 1];
      this.label.position.set(end.x + 12 / this.scale, end.y - 12 / this.scale);
    }
    this.label.scale.set(1 / this.scale);
  }
}
