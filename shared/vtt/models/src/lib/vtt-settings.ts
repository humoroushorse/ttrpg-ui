import { VttProfileId } from './vtt-profile';
import { VttBadgeView } from './vtt.model';

/** Grid line widths a viewer can pick, in CSS pixels (2 device pixels each on a 2× screen) */
export type VttGridLinePx = 1 | 1.5 | 2.5;
export const VTT_GRID_LINE_OPTIONS: readonly VttGridLinePx[] = [1, 1.5, 2.5];

export type VttBadgeMode = VttBadgeView['mode'];
export const VTT_BADGE_MODES: readonly VttBadgeMode[] = ['all', 'selected'];
/** Per-token badge choices kept at most; the oldest go first */
export const VTT_MAX_TOKEN_BADGES = 200;

/**
 * How this viewer likes the table drawn, kept per browser. The scene's own look (grid color and
 * opacity) is the GM's; these are about each viewer's screen and eyes.
 */
/** How far a panel was dragged from where its styles put it, in CSS pixels */
export interface VttPanelOffset {
  x: number;
  y: number;
}

export interface VttViewSettings {
  profile: VttProfileId;
  gridLinePx: VttGridLinePx;
  /** tokens' badges (the game's HUD) */
  badges: VttBadgeView;
  /** by panel id */
  panels: Readonly<Record<string, VttPanelOffset>>;
  /** ids of the panels the viewer closed from the toolbar (shown until then) */
  hiddenPanels: readonly string[];
  /** ids of the panels the viewer opened from the toolbar (closed until then) */
  openPanels: readonly string[];
}

export const VTT_DEFAULT_VIEW_SETTINGS: Readonly<VttViewSettings> = {
  // no device detection yet: a phone on Desktop would keep maps four times the size it holds well,
  // a desktop on Laptop only loses MSAA
  profile: 'laptop',
  gridLinePx: 1,
  badges: { mode: 'all', hiddenGroups: [], tokens: {} },
  panels: {},
  hiddenPanels: [],
  openPanels: [],
};
