import { Container, Graphics, SmoothGraphics } from 'pixi.js';
import { VttArea, VttScene } from '@ttrpg-ui/shared/vtt/models';
import { VttCamera } from '@ttrpg-ui/shared/vtt/util';
import { VTT_LAYER_Z, VttCanvasContext, VttLayer } from '../canvas-api';

/** The outline, in CSS pixels at any zoom */
const LINE_PX = 2;
const FILL_ALPHA = 0.12;

/**
 * Marked areas under the tokens (an arrival zone; later spell areas): a tinted fill and an outline per
 * area. One Graphics, redrawn only when the areas, the scene's grid or the zoom change (the outline keeps
 * its width on screen); panning only moves the world.
 */
export class VttAreaLayer implements VttLayer {
  private readonly container = new Container({ zIndex: VTT_LAYER_Z.effects, eventMode: 'none' });
  private readonly shapes: Graphics;
  private areas: readonly VttArea[] = [];
  private scene: VttScene | null = null;
  private scale = 1;

  constructor(private readonly ctx: VttCanvasContext) {
    // without MSAA, SmoothGraphics antialiases the outline in its shader
    this.shapes = ctx.profile.antialias ? new Graphics() : new SmoothGraphics();
    this.container.addChild(this.shapes);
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

  destroy(): void {
    this.shapes.destroy({ context: true });
    this.container.destroy();
  }

  private redraw(): void {
    const shapes = this.shapes.clear();
    const scene = this.scene;
    if (scene) {
      const { cellPx, gridOffset } = scene;
      const lineWidth = LINE_PX / this.scale;
      for (const a of this.areas) {
        const color = this.ctx.theme[a.tone];
        const { x, y, width, height } = a.rect;
        shapes
          .rect(gridOffset.x + x * cellPx, gridOffset.y + y * cellPx, width * cellPx, height * cellPx)
          .fill({ color, alpha: FILL_ALPHA })
          // inside the area, so its edge sits on the grid line
          .stroke({ width: lineWidth, color, alignment: 1 });
      }
    }
    this.ctx.invalidate();
  }
}
