import { Container, Sprite, Texture } from 'pixi.js';
import { VttPing, VttScene } from '@ttrpg-ui/shared/vtt/models';
import { VTT_LAYER_Z, VttCanvasContext, VttLayer } from '../canvas-api';
import { userColor } from '../render/theme';

const DURATION_MS = 1400;
/** the second ring starts this much later */
const ECHO_MS = 300;

/** "Look here": two rings growing and fading at a point, in the pinger's color */
export class VttPingLayer implements VttLayer {
  private readonly container = new Container({ zIndex: VTT_LAYER_Z.pings, eventMode: 'none' });
  private lastId = 0;
  /** the first call only marks what's already there as seen: a remade stage doesn't replay old pings */
  private primed = false;

  constructor(
    private readonly ctx: VttCanvasContext,
    private readonly ring: Texture,
  ) {}

  attach(world: Container): void {
    world.addChild(this.container);
  }

  /** Draws the pings it hasn't drawn yet */
  add(pings: readonly VttPing[], scene: VttScene | null): void {
    if (!this.primed) {
      this.primed = true;
      this.lastId = pings.reduce((max, p) => Math.max(max, p.id), 0);
      return;
    }
    for (const ping of pings) {
      if (ping.id <= this.lastId) continue;
      this.lastId = ping.id;
      if (!scene || ping.sceneId !== scene.id) continue;
      const at = {
        x: scene.gridOffset.x + ping.at.x * scene.cellPx,
        y: scene.gridOffset.y + ping.at.y * scene.cellPx,
      };
      const color = ping.own ? this.ctx.theme.primary : userColor(ping.actorId);
      this.spawn(at.x, at.y, scene.cellPx, color, 0);
      this.spawn(at.x, at.y, scene.cellPx, color, ECHO_MS);
    }
  }

  setScene(): void {
    for (const child of this.container.removeChildren()) child.destroy();
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }

  private spawn(x: number, y: number, cellPx: number, tint: number, delayMs: number): void {
    const sprite = new Sprite({ texture: this.ring, tint, anchor: 0.5, alpha: 0 });
    sprite.position.set(x, y);
    this.container.addChild(sprite);
    let start = -1;
    this.ctx.animate((now) => {
      if (sprite.destroyed) return false;
      if (start < 0) start = now + delayMs;
      // 0 to 1 over the ring's life; below 0 while it waits
      const progress = (now - start) / DURATION_MS;
      if (progress >= 1) {
        sprite.destroy();
        return false;
      }
      if (progress < 0) return true;
      sprite.setSize(cellPx * (0.4 + 1.8 * progress));
      sprite.alpha = 1 - progress;
      return true;
    });
  }
}
