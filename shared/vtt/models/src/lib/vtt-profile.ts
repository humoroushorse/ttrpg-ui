/**
 * Quality settings for the canvas, picked from a dropdown (no device detection yet). Why each one, and
 * what it costs: docs/vtt/performance.md. Numbers are starting points, to tune on real devices.
 */
export interface VttProfile {
  /** Cap on the screen's pixel ratio; 2 is four times the pixels of 1 */
  maxResolution: number;
  /** MSAA; without it outlines are drawn with SmoothGraphics */
  antialias: boolean;
  /** cacheAsTexture on static layers (walls, terrain, drawings), once there are any */
  cacheStaticLayers: boolean;
  cacheResolution: number;
  /** Biggest single map texture; bigger maps are split. Never above what the GPU allows */
  maxMapPiecePx: number;
  /**
   * Biggest map kept, in millions of pixels (4 bytes each, plus a third for mipmaps); bigger maps are
   * scaled down while decoding
   */
  maxMapMegapixels: number;
  /** Frame cap while something animates (pings, gliding tokens) */
  animationFps: number;
  /** Others' live drags, once they're sent */
  showOthersDrag: boolean;
}

export type VttProfileId = 'desktop' | 'laptop' | 'phone';
/** What the dropdown shows: a profile, or "Custom" once a setting is changed by hand */
export type VttProfileChoice = VttProfileId | 'custom';

export const VTT_PROFILES: Readonly<Record<VttProfileId, Readonly<VttProfile>>> = {
  desktop: {
    maxResolution: 2,
    antialias: true,
    cacheStaticLayers: false,
    cacheResolution: 1,
    maxMapPiecePx: 8192,
    maxMapMegapixels: 64,
    animationFps: 60,
    showOthersDrag: true,
  },
  laptop: {
    maxResolution: 1.5,
    antialias: false,
    cacheStaticLayers: true,
    cacheResolution: 1,
    maxMapPiecePx: 4096,
    maxMapMegapixels: 32,
    animationFps: 60,
    showOthersDrag: true,
  },
  phone: {
    maxResolution: 1,
    antialias: false,
    cacheStaticLayers: true,
    cacheResolution: 0.75,
    maxMapPiecePx: 2048,
    maxMapMegapixels: 16,
    animationFps: 30,
    showOthersDrag: false,
  },
};
