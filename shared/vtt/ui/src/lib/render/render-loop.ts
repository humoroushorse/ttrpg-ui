/** One animation: called each frame with the time; returns false when it's done */
export type VttAnimation = (now: number) => boolean;

/**
 * Draws only when something changed: `invalidate()` asks for one frame, and frames keep coming only
 * while an animation runs (capped at `fps`). A still table draws nothing. docs/vtt/performance.md
 */
export class VttRenderLoop {
  private dirty = false;
  private frame = 0;
  private lastStep = 0;
  private readonly animations = new Set<VttAnimation>();

  constructor(
    private readonly draw: () => void,
    private fps: number,
  ) {}

  invalidate(): void {
    this.dirty = true;
    this.schedule();
  }

  animate(step: VttAnimation): void {
    this.animations.add(step);
    this.schedule();
  }

  destroy(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.animations.clear();
  }

  private schedule(): void {
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number) => {
    this.frame = 0;
    // a little under the interval, so a 30 fps cap doesn't skip to 20 on a 60 Hz screen
    if (this.animations.size && now - this.lastStep >= 1000 / this.fps - 4) {
      this.lastStep = now;
      for (const step of this.animations) {
        if (!step(now)) this.animations.delete(step);
      }
      this.dirty = true;
    }
    if (this.dirty) {
      this.dirty = false;
      this.draw();
    }
    if (this.animations.size) this.schedule();
  };
}
