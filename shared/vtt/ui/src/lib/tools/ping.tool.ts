import { VttPoint } from '@ttrpg-ui/shared/vtt/models';
import { clampPoint } from '@ttrpg-ui/shared/vtt/util';
import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '../canvas-api';

/** a press that moves further than this (CSS pixels) is a drag, not a ping */
const SLOP_PX = 8;

/** Click (or tap) to ping that spot for everyone on the scene */
class PingTool implements VttToolHandler {
  private start: VttPoint | null = null;

  constructor(private readonly ctx: VttToolContext) {}

  down(pointer: VttToolPointer): void {
    this.start = pointer.screen;
  }

  move(): void {
    // nothing to show while pressed
  }

  up(pointer: VttToolPointer): void {
    const start = this.start;
    this.start = null;
    const scene = this.ctx.scene();
    if (!start || !scene || Math.hypot(pointer.screen.x - start.x, pointer.screen.y - start.y) > SLOP_PX) return;
    this.ctx.emit.ping(clampPoint(scene, pointer.cells));
  }

  cancel(): void {
    this.start = null;
  }

  hover(): void {
    this.ctx.setCursor('crosshair');
  }
}

export const pingTool: VttToolFactory = { id: 'ping', create: (ctx) => new PingTool(ctx) };
