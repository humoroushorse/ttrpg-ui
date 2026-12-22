/**
 * How much room there is, the same three steps everywhere: compact (a phone, or a narrow panel), medium, and wide.
 * The app's screen decides app-wide behaviour (SharedScreenService); a table goes by its own width.
 */
export type ScreenProfile = 'compact' | 'medium' | 'wide';

/** where each step starts, in rem: compact is under medium's */
export const SCREEN_STEPS_REM = { medium: 40, wide: 64 } as const;

/** the root font size, for a width in pixels; 16 when there's no document (tests, the server) */
export function remPx(): number {
  if (typeof document === 'undefined') return 16;
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

/** The step a width in pixels is at */
export function screenProfile(widthPx: number, rem = remPx()): ScreenProfile {
  if (widthPx < SCREEN_STEPS_REM.medium * rem) return 'compact';
  if (widthPx < SCREEN_STEPS_REM.wide * rem) return 'medium';
  return 'wide';
}
