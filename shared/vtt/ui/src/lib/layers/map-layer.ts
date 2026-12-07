import { Container, Sprite } from 'pixi.js';
import { VttBackgroundSource, VttScene } from '@ttrpg-ui/shared/vtt/models';
import { VTT_LAYER_Z, VttCanvasContext, VttLayer } from '../canvas-api';
import { loadImage, splitImage, textureOf, VttImageError } from '../render/images';

/**
 * The map image, in scene pixels (its own). Kept within the profile's size (scaled down while
 * decoding), and split into pieces no bigger than the profile's or the GPU's texture limit.
 */
export class VttMapLayer implements VttLayer {
  private readonly container = new Container({ zIndex: VTT_LAYER_Z.map, eventMode: 'none' });
  private key = '';
  private abort: AbortController | null = null;

  constructor(private readonly ctx: VttCanvasContext) {}

  attach(world: Container): void {
    world.addChild(this.container);
  }

  setScene(scene: VttScene | null): void {
    const key = scene ? JSON.stringify(scene.background) : '';
    if (key === this.key) return;
    this.key = key;
    this.clear();
    this.ctx.invalidate();
    if (scene?.background.length) void this.load(scene.background, key);
  }

  destroy(): void {
    // no size report: the canvas (and its outputs) may be on its way out
    this.clear(false);
    this.container.destroy();
  }

  private async load(sources: VttBackgroundSource[], key: string): Promise<void> {
    const abort = (this.abort = new AbortController());
    const { profile, maxTextureSize } = this.ctx;
    let reason = '';
    // best copy first; the next one when a copy can't be fetched or decoded
    for (const source of sources) {
      try {
        const image = await loadImage(
          source.url,
          { maxPixels: profile.maxMapMegapixels * 1_000_000, maxSide: Infinity },
          abort.signal,
        );
        // the bitmap may be smaller than the image: scaled down while decoding
        const scaleX = image.width / image.bitmap.width;
        const scaleY = image.height / image.bitmap.height;
        const pieces = await splitImage(image.bitmap, Math.min(profile.maxMapPiecePx, maxTextureSize));
        if (abort.signal.aborted || key !== this.key) {
          for (const p of pieces) p.bitmap.close();
          return;
        }
        for (const p of pieces) {
          const sprite = new Sprite(textureOf(p.bitmap, true));
          sprite.cullable = true;
          sprite.position.set(p.x * scaleX, p.y * scaleY);
          sprite.scale.set(scaleX, scaleY);
          this.container.addChild(sprite);
        }
        this.ctx.mapSize({ width: image.width, height: image.height });
        this.ctx.invalidate();
        return;
      } catch (error) {
        if (abort.signal.aborted) return;
        reason = error instanceof VttImageError ? error.message : String(error);
      }
    }
    this.ctx.problem(`The map couldn't load. ${reason}`);
  }

  private clear(report = true): void {
    if (report) this.ctx.mapSize(null);
    this.abort?.abort();
    this.abort = null;
    for (const child of this.container.removeChildren()) child.destroy({ texture: true, textureSource: true });
  }
}
