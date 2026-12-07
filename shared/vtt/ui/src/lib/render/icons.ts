import { ImageSource, Texture } from 'pixi.js';

/** Texture pixels per icon: a Medium token's icon on a 2× screen at 400% zoom is about this big */
const ICON_PX = 64;
/**
 * An outline's stroke, in texture pixels; half of it falls outside the glyph. About 1 screen pixel around
 * a Medium token's corner icon at 100%
 */
const OUTLINE_PX = 5;

/**
 * Badge icons: each glyph of the icon font (a Material Icons ligature, 'shield', 'visibility_off')
 * drawn once in white on a small canvas, shared by every token that shows it and tinted per badge, so
 * they batch. Until the font has loaded a ligature would draw as its letters, so nothing is made before
 * then; `onReady` runs once it has, for the tokens to be drawn again.
 */
export class VttIcons {
  /** the font arrived after the tokens were drawn */
  onReady: (() => void) | null = null;
  private readonly textures = new Map<string, Texture>();
  private readonly outlines = new Map<string, Texture>();
  private loaded: boolean;

  constructor(private readonly font: string) {
    const cssFont = this.cssFont();
    this.loaded = document.fonts.check(cssFont);
    if (!this.loaded) {
      void document.fonts
        .load(cssFont)
        .then((faces) => {
          if (!faces.length || this.loaded) return;
          this.loaded = true;
          this.onReady?.();
        })
        .catch(() => undefined);
    }
  }

  /** The glyph's texture; null until the font has loaded */
  get(name: string): Texture | null {
    return this.make(this.textures, name, false);
  }

  /** The glyph grown by a thin stroke, drawn under it as a border; null until the font has loaded */
  outline(name: string): Texture | null {
    return this.make(this.outlines, name, true);
  }

  destroy(): void {
    for (const cache of [this.textures, this.outlines]) {
      for (const texture of cache.values()) texture.destroy(true);
      cache.clear();
    }
  }

  private make(cache: Map<string, Texture>, name: string, stroke: boolean): Texture | null {
    if (!this.loaded) return null;
    let texture = cache.get(name);
    if (!texture) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = ICON_PX;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.font = this.cssFont();
      ctx.fillStyle = ctx.strokeStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (stroke) {
        ctx.lineWidth = OUTLINE_PX;
        ctx.lineJoin = 'round';
        ctx.strokeText(name, ICON_PX / 2, ICON_PX / 2);
      }
      ctx.fillText(name, ICON_PX / 2, ICON_PX / 2);
      texture = new Texture({ source: new ImageSource({ resource: canvas, scaleMode: 'linear' }) });
      cache.set(name, texture);
    }
    return texture;
  }

  private cssFont(): string {
    return `${ICON_PX}px "${this.font}"`;
  }
}
