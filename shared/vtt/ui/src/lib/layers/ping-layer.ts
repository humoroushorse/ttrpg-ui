import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { Cell, VttPing, VttScene } from '@ttrpg-ui/shared/vtt/models';
import { VTT_LAYER_Z, VttCanvasContext, VttLayer } from '../canvas-api';
import { userColor } from '../render/theme';

const DURATION_MS = 1400;
/** the second ring starts this much later */
const ECHO_MS = 300;
/** a token that went through a link: how long its arrow and ring show, and how many times the ring pulses */
const WENT_MS = 3000;
const WENT_PULSES = 3;

/** whether the viewer asked for less motion: then nothing grows or pulses, it only fades */
function lessMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * "Look here": two rings growing and fading at a point, in the pinger's color. A token that went through a link: an
 * arrow from where it left to where it came out, and a ring pulsing on it, in the theme's warning color
 */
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
      if (ping.kind === 'went') {
        this.went(ping, scene);
        continue;
      }
      const at = this.point(scene, ping.at, 0);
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

  /** a cell's corner in world pixels, or the middle of a footprint `size` cells across with its top-left there */
  private point(scene: VttScene, cell: Cell, size: number): { x: number; y: number } {
    return {
      x: scene.gridOffset.x + (cell.x + size / 2) * scene.cellPx,
      y: scene.gridOffset.y + (cell.y + size / 2) * scene.cellPx,
    };
  }

  private went(ping: VttPing, scene: VttScene): void {
    const size = ping.sizeCells ?? 1;
    const to = this.point(scene, ping.at, size);
    const tint = this.ctx.theme.warn;
    const still = lessMotion();
    const pieces: Container[] = [];
    if (ping.from) {
      const from = this.point(scene, ping.from, 1);
      pieces.push(arrow(from, to, scene.cellPx, tint));
    }
    const ring = new Sprite({ texture: this.ring, tint, anchor: 0.5 });
    ring.position.set(to.x, to.y);
    ring.setSize(scene.cellPx * size * 1.4);
    pieces.push(ring);
    for (const piece of pieces) this.container.addChild(piece);
    let start = -1;
    this.ctx.animate((now) => {
      if (ring.destroyed) return false;
      if (start < 0) start = now;
      const progress = (now - start) / WENT_MS;
      if (progress >= 1) {
        for (const piece of pieces) piece.destroy();
        return false;
      }
      // fades over its last third; pulses meanwhile unless the viewer asked for less motion
      const fade = Math.min(1, (1 - progress) * 3);
      for (const piece of pieces) piece.alpha = fade;
      if (!still) {
        const pulse = (progress * WENT_PULSES) % 1;
        ring.setSize(scene.cellPx * size * (1.2 + 0.5 * pulse));
        ring.alpha = fade * (1 - 0.6 * pulse);
      }
      return true;
    });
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

/** A line with a head, from one point to the other, stopping short of the token it points at */
function arrow(from: { x: number; y: number }, to: { x: number; y: number }, cellPx: number, tint: number): Graphics {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  const line = new Graphics();
  if (length < 1) return line;
  const ux = dx / length;
  const uy = dy / length;
  const end = { x: to.x - ux * cellPx * 0.6, y: to.y - uy * cellPx * 0.6 };
  const head = cellPx * 0.35;
  line
    .moveTo(from.x, from.y)
    .lineTo(end.x, end.y)
    .stroke({ width: Math.max(cellPx * 0.08, 2), color: tint });
  line
    .poly([
      end.x + ux * head,
      end.y + uy * head,
      end.x - uy * head * 0.6,
      end.y + ux * head * 0.6,
      end.x + uy * head * 0.6,
      end.y - ux * head * 0.6,
    ])
    .fill({ color: tint });
  return line;
}
