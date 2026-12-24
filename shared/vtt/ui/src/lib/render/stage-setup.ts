import { Application, BitmapFont, CullerPlugin, extensions, Renderer, RendererType, Ticker } from 'pixi.js';
import type { WebGLRenderer, WebGPURenderer } from 'pixi.js';
import { VttProfile } from '@ttrpg-ui/shared/vtt/models';
import { VttTokenArt } from '../layers/token-layer';
import { VttIcons } from './icons';
import { shapeTexture } from './images';
import { readTheme, VttTheme } from './theme';

let cullerAdded = false;
let fonts = 0;
/** What the shared ring and disc textures are drawn at; ring width as a share of it */
const ART_PX = 256;
const RING_SHARE = 0.06;

/** What a stage is made from: the Pixi app on its canvas in the host, the theme, the label font, the token art */
export interface VttStageParts {
  app: Application;
  theme: VttTheme;
  /** the BitmapFont installed for labels (a fontFamily) */
  labelFont: string;
  art: VttTokenArt;
}

/**
 * Makes a stage's Pixi app (no ticker, no event system, frames only on demand) in `host`, reads the theme, installs
 * the label font once the app's font has arrived, and draws the shared token art
 */
export async function createStageParts(options: {
  host: HTMLElement;
  profile: VttProfile;
  iconFont: string;
}): Promise<VttStageParts> {
  if (!cullerAdded) {
    // v8 doesn't cull on its own; this culls the stage before each app.render()
    extensions.add(CullerPlugin);
    cullerAdded = true;
  }
  const { host, profile } = options;
  const canvas = document.createElement('canvas');
  canvas.style.display = 'block';
  canvas.style.touchAction = 'none';
  const app = new Application();
  await app.init({
    canvas,
    width: Math.max(host.clientWidth, 1),
    height: Math.max(host.clientHeight, 1),
    resolution: Math.min(window.devicePixelRatio || 1, profile.maxResolution),
    autoDensity: true,
    antialias: profile.antialias,
    backgroundAlpha: 0,
    preference: 'webgl',
    autoStart: false,
    sharedTicker: false,
    eventMode: 'none',
    eventFeatures: { move: false, globalMove: false, click: false, wheel: false },
    // frames come only on change, so culling must use this frame's transforms: with last frame's,
    // a token panned into view would stay hidden until something else drew a frame
    culler: { updateTransform: true },
    // the layers free their own textures; Pixi's collector would drop an off-screen map piece after
    // a minute idle, and panning back would re-upload it (up to 256 MB) in one frame
    gcActive: false,
    // the token list (lib-vtt-token-list) is the canvas's keyboard and screen-reader way in; Pixi's own
    // layer would wake on Tab with nothing in it (the stage turns Pixi's events off)
    accessibilityOptions: { enabledByDefault: false, activateOnTab: false },
  });
  // Ticker.system's requestAnimationFrame loop would wake a phone 60 times a second at a still table,
  // and nothing here uses it
  Ticker.system.autoStart = false;
  Ticker.system.stop();
  host.appendChild(canvas);
  const theme = readTheme(host);
  // glyphs drawn before the app's font arrives would be in the fallback font for good
  await Promise.race([
    document.fonts.load(`48px ${theme.fontFamily}`).catch(() => undefined),
    // eslint-disable-next-line no-restricted-globals -- doesn't wait for the font forever; it only settles a promise
    new Promise((resolve) => setTimeout(resolve, 2000)),
  ]);
  const labelFont = `vtt-label-${++fonts}`;
  BitmapFont.install({
    name: labelFont,
    style: {
      fontFamily: theme.fontFamily,
      fontSize: 48,
      fill: theme.onSurface,
      stroke: { color: theme.surface, width: 6, join: 'round' },
    },
    // labels grow with the zoom (to 400%), so glyphs at twice their size stay sharp most of the way
    resolution: 2,
    // room for the stroke, or it's clipped at the glyph's edge
    padding: 8,
    chars: [[' ', '~']],
  });
  const art: VttTokenArt = {
    disc: shapeTexture(ART_PX, (ctx, size) => {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
      ctx.fill();
    }),
    ring: shapeTexture(ART_PX, (ctx, size) => {
      ctx.lineWidth = size * RING_SHARE;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, (size - ctx.lineWidth) / 2 - 1, 0, Math.PI * 2);
      ctx.stroke();
    }),
    emphasis: shapeTexture(ART_PX, (ctx, size) => {
      ctx.lineWidth = size * RING_SHARE * 2;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, (size - ctx.lineWidth) / 2 - 1, 0, Math.PI * 2);
      ctx.stroke();
    }),
    icons: new VttIcons(options.iconFont),
  };
  return { app, theme, labelFont, art };
}

/** This GPU's limit, in pixels on a side */
export function maxTextureSize(renderer: Renderer): number {
  if (renderer.type === RendererType.WEBGL) {
    const gl = (renderer as WebGLRenderer).gl;
    return gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  }
  if (renderer.type === RendererType.WEBGPU)
    return (renderer as WebGPURenderer).gpu.device.limits.maxTextureDimension2D;
  return 4096;
}
