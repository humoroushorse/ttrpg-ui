import { Color } from 'pixi.js';
import { VttAreaTone } from '@ttrpg-ui/shared/vtt/models';

/** Theme colors as Pixi numbers (0xRRGGBB); Pixi can't read CSS variables */
export type VttTheme = Readonly<Record<VttAreaTone | 'surface' | 'onSurface', number>> & { fontFamily: string };

/**
 * Stands for "the theme doesn't set this token": an undefined var() would otherwise resolve to the
 * inherited text color and look like a real one
 */
const UNSET = 'rgb(1, 2, 3)';
const UNSET_RGB = 0x010203;

// each tone's token, with a fallback for themes that don't define it (the teal ones have no warning or info).
// None of the themes has a success color yet, and their tertiary is another accent, not a green: `ok`
// (healthy, a helpful effect) is the default theme's green until they do
const TOKENS: Record<keyof Omit<VttTheme, 'fontFamily'>, string> = {
  primary: 'var(--g-color-primary)',
  info: 'var(--g-color-info, var(--g-color-primary))',
  ok: `var(--g-color-success, ${UNSET})`,
  warn: 'var(--g-color-warning, var(--g-color-error))',
  bad: 'var(--g-color-error)',
  neutral: 'var(--g-color-outline)',
  // the VTT's own token, which no theme sets yet: a cyan apart from the areas' tones
  link: `var(--vtt-link, ${UNSET})`,
  surface: 'var(--g-color-surface)',
  onSurface: 'var(--g-color-on-surface)',
};

type ThemeColor = keyof typeof TOKENS;

/**
 * Used for a token that resolves to something Pixi can't read (`color(srgb ...)` from a color-mix),
 * or that the theme doesn't set, per mode. The default themes' values (the tokens.scss of
 * default-theme-light and default-theme-dark in shared/scss/themes); `ok` is a green the themes don't
 * have yet.
 */
const FALLBACK: Record<'light' | 'dark', Record<ThemeColor, number>> = {
  light: {
    primary: 0x6750a4, // purple 40
    info: 0x0062a2, // blue 40
    ok: 0x2e7d32, // green 40
    warn: 0x923f00, // orange 40
    bad: 0xba1a1a, // red 40
    neutral: 0x767676, // neutral 50
    link: 0x006a6a, // cyan 40
    surface: 0xf9f9f9, // neutral 98
    onSurface: 0x1c1c1c, // neutral 10
  },
  dark: {
    primary: 0xcfbcff, // purple 80
    info: 0xa0c9ff, // blue 80
    ok: 0x81c995, // green 80
    warn: 0xffb68e, // orange 80
    bad: 0xffb4ab, // red 80
    neutral: 0x909090, // neutral 60
    link: 0x4cdada, // cyan 80
    surface: 0x1c1c1c, // neutral 10
    onSurface: 0xe2e2e2, // neutral 90
  },
};

function parse(css: string): number | null {
  try {
    return new Color(css).toNumber();
  } catch {
    return null;
  }
}

/** Rough brightness, 0 to 1; enough to tell a dark surface from a light one */
export function brightness(rgb: number): number {
  return (0.2126 * ((rgb >> 16) & 0xff) + 0.7152 * ((rgb >> 8) & 0xff) + 0.0722 * (rgb & 0xff)) / 255;
}

/**
 * The themes don't mark their mode in CSS (no `color-scheme`), and the theme service is out of this
 * library's reach, so the surface color decides; the OS setting if even that can't be read
 */
function modeOf(surface: number | null): 'light' | 'dark' {
  if (surface !== null) return brightness(surface) < 0.5 ? 'dark' : 'light';
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Reads the theme under `host` once. A probe element resolves each token through the cascade, so
 * `var()` fallbacks and any color syntax come back as `rgb(...)`. A theme switch shows on the next
 * table load.
 */
export function readTheme(host: HTMLElement): VttTheme {
  const probe = document.createElement('span');
  probe.style.display = 'none';
  host.appendChild(probe);
  try {
    const read = {} as Record<ThemeColor, number | null>;
    for (const [name, value] of Object.entries(TOKENS) as [ThemeColor, string][]) {
      probe.style.color = value;
      const color = parse(getComputedStyle(probe).color);
      read[name] = color === UNSET_RGB ? null : color;
    }
    const fallback = FALLBACK[modeOf(read.surface)];
    const colors = {} as Record<ThemeColor, number>;
    for (const name of Object.keys(TOKENS) as ThemeColor[]) colors[name] = read[name] ?? fallback[name];
    return { ...colors, fontFamily: getComputedStyle(host).fontFamily || 'sans-serif' };
  } finally {
    probe.remove();
  }
}

/** A steady color per user, for their pings */
export function userColor(userId: string): number {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  return new Color({ h: Math.abs(hash) % 360, s: 70, l: 55 }).toNumber();
}
