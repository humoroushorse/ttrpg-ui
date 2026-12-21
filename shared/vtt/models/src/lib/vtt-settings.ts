import { VttProfileId } from './vtt-profile';
import { VttBadgeView, VttCoverRule, VttMeasureKind, VttShapeOrigin } from './vtt.model';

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
  /** what the viewer hid of the map's layers (areas by kind, later scene links): for them only */
  layers: VttLayerView;
  measure: VttMeasureSettings;
  /** a dragged token's path: the straight way it's dragged (warning of what's in the way), or the cheapest round it */
  dragPath: VttDragPath;
}
export type VttDragPath = 'straight' | 'smart';

/** Who sees what the viewer shows: everyone on the scene, the viewer and the game masters, or the viewer alone */
export type VttShare = 'everyone' | 'gms' | 'self';
export const VTT_SHARES: readonly VttShare[] = ['everyone', 'gms', 'self'];
/** How the viewer measures: the last measure tool, who sees it, whether it stays, and how shapes show */
export interface VttMeasureSettings {
  kind: VttMeasureKind;
  /** who sees it besides the viewer, with their name: everyone on the scene, the game masters, or nobody */
  share: VttShare;
  /** it stays when the pointer lets go, until cleared or the next one */
  sticky: boolean;
  /** shapes show the squares they cover, their outline, or both (at least one) */
  squares: boolean;
  outline: boolean;
  /** null: the game's (VttSystem.shapeCover, shapeOrigin) */
  cover: VttCoverRule | null;
  origin: VttShapeOrigin | null;
  /** a learning note: a move's label says why it may pass a creature the rules let it (VttSystem.passageNote) */
  explain: boolean;
}

export const VTT_MEASURE_KINDS: readonly VttMeasureKind[] = [
  'squares',
  'terrain',
  'path',
  'ruler',
  'circle',
  'cone',
  'square',
];

export interface VttLayerView {
  /** layers hidden whole */
  hidden: readonly string[];
  /** items hidden on their own (an area), the newest last */
  hiddenItems: readonly string[];
}

/** the most items kept hidden: the oldest go first, so ones long gone don't pile up */
export const VTT_MAX_HIDDEN_LAYER_ITEMS = 500;

export const VTT_DEFAULT_VIEW_SETTINGS: Readonly<VttViewSettings> = {
  // no device detection yet: a phone on Desktop would keep maps four times the size it holds well,
  // a desktop on Laptop only loses MSAA
  profile: 'laptop',
  gridLinePx: 1,
  badges: { mode: 'all', hiddenGroups: [], tokens: {} },
  panels: {},
  hiddenPanels: [],
  openPanels: [],
  layers: { hidden: [], hiddenItems: [] },
  measure: {
    kind: 'squares',
    share: 'self',
    sticky: false,
    squares: true,
    outline: true,
    cover: null,
    origin: null,
    explain: true,
  },
  dragPath: 'straight',
};
