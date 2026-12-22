import { computed, inject, Injectable, Provider, signal } from '@angular/core';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import {
  VTT_BADGE_MODES,
  VTT_DEFAULT_VIEW_SETTINGS,
  VTT_GRID_LINE_OPTIONS,
  VTT_MAX_HIDDEN_LAYER_ITEMS,
  VTT_MAX_TOKEN_BADGES,
  VTT_PROFILES,
  VttBadgeMode,
  VttBadgeView,
  VttDragPath,
  VttGridLinePx,
  VttLayerView,
  VttMeasureSettings,
  VTT_MEASURE_KINDS,
  VTT_COVER_RULES,
  VTT_SHAPE_ORIGINS,
  VTT_SHARES,
  VttCoverRule,
  VttShare,
  VttShapeOrigin,
  VttPanelOffset,
  VTT_PANEL_ORDER,
  VTT_DOCK_WIDTH_REM,
  VttDockSettings,
  VttProfile,
  VttProfileId,
  VttViewSettings,
} from '@ttrpg-ui/shared/vtt/models';

// persistent: device settings, kept through logout (which clears the rest of the namespace)
const KEY = 'vtt.settings';

/** a saved list of ids (panels, layers); anything else is none */
const panelIds = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];

/**
 * The viewer's table settings, kept per browser: the device profile (docs/vtt/performance.md), the
 * grid line width, and which badges tokens show (on all or the selected one, which groups, per token).
 * Later, per user on the server, so they follow the user to another device.
 */
@Injectable({ providedIn: 'root' })
export class VttSettingsService {
  private readonly storage = inject(SharedLocalStorageService);
  private readonly settings = signal<VttViewSettings>(this.read());

  readonly profileId = computed(() => this.settings().profile);
  readonly profile = computed<VttProfile>(() => VTT_PROFILES[this.settings().profile]);
  readonly gridLinePx = computed(() => this.settings().gridLinePx);
  readonly badges = computed(() => this.settings().badges);
  readonly panels = computed(() => this.settings().panels);
  readonly panelOrder = computed(() => this.settings().panelOrder);
  readonly dock = computed(() => this.settings().dock);
  readonly hiddenPanels = computed(() => this.settings().hiddenPanels);
  readonly openPanels = computed(() => this.settings().openPanels);
  readonly layers = computed(() => this.settings().layers);
  readonly measure = computed(() => this.settings().measure);
  readonly dragPath = computed(() => this.settings().dragPath);

  setProfile(profile: VttProfileId): void {
    this.save({ ...this.settings(), profile });
  }

  setGridLinePx(gridLinePx: VttGridLinePx): void {
    this.save({ ...this.settings(), gridLinePx });
  }

  setBadgeMode(mode: VttBadgeMode): void {
    this.saveBadges({ ...this.badges(), mode });
  }

  /** A badge group shown or hidden on every token */
  setBadgeGroup(group: string, shown: boolean): void {
    const hidden = this.badges().hiddenGroups.filter((g) => g !== group);
    this.saveBadges({ ...this.badges(), hiddenGroups: shown ? hidden : [...hidden, group] });
  }

  /** One token's badges always shown, never, or as the mode says (null) */
  setTokenBadges(tokenId: string, pick: 'show' | 'hide' | null): void {
    const tokens = { ...this.badges().tokens };
    delete tokens[tokenId];
    if (pick) tokens[tokenId] = pick;
    // the oldest choices go first (insertion order), so tokens long gone don't pile up
    const ids = Object.keys(tokens);
    for (const id of ids.slice(0, Math.max(ids.length - VTT_MAX_TOKEN_BADGES, 0))) delete tokens[id];
    this.saveBadges({ ...this.badges(), tokens });
  }

  setPanel(id: string, offset: VttPanelOffset): void {
    this.save({ ...this.settings(), panels: { ...this.panels(), [id]: offset } });
  }

  setPanelShown(id: string, shown: boolean): void {
    const hidden = this.hiddenPanels().filter((p) => p !== id);
    this.save({ ...this.settings(), hiddenPanels: shown ? hidden : [...hidden, id] });
  }

  setPanelOpen(id: string, open: boolean): void {
    const others = this.openPanels().filter((p) => p !== id);
    this.save({ ...this.settings(), openPanels: open ? [...others, id] : others });
  }

  /** What the viewer hides of the map's layers, for them only */
  setLayers(layers: VttLayerView): void {
    const items = [...new Set(layers.hiddenItems)];
    const hiddenItems = items.slice(Math.max(items.length - VTT_MAX_HIDDEN_LAYER_ITEMS, 0));
    this.save({ ...this.settings(), layers: { hidden: [...new Set(layers.hidden)], hiddenItems } });
  }

  setMeasure(changes: Partial<VttMeasureSettings>): void {
    this.save({ ...this.settings(), measure: { ...this.measure(), ...changes } });
  }

  setDragPath(dragPath: VttDragPath): void {
    this.save({ ...this.settings(), dragPath });
  }

  /** their places, sizes and order, and the dock: every panel floats again */
  resetPanels(): void {
    this.save({ ...this.settings(), panels: {}, panelOrder: [], dock: VTT_DEFAULT_VIEW_SETTINGS.dock });
  }
  setDock(changes: Partial<VttDockSettings>): void {
    const dock = { ...this.dock(), ...changes };
    this.save({ ...this.settings(), dock: { ...dock, panels: [...new Set(dock.panels)] } });
  }

  setPanelOrder(panelOrder: readonly string[]): void {
    this.save({ ...this.settings(), panelOrder: [...panelOrder] });
  }

  private saveBadges(badges: VttBadgeView): void {
    this.save({ ...this.settings(), badges });
  }

  private save(settings: VttViewSettings): void {
    this.settings.set(settings);
    this.storage.setPersistent(KEY, settings);
  }

  /** What was saved, field by field; anything missing or unknown is the default */
  private read(): VttViewSettings {
    const saved = this.storage.getPersistent<Partial<Record<keyof VttViewSettings, unknown>>>(KEY);
    const profile = saved?.profile;
    const line = saved?.gridLinePx;
    const badges = (saved?.badges ?? {}) as Partial<Record<keyof VttBadgeView, unknown>>;
    const layers = (saved?.layers ?? {}) as Partial<Record<keyof VttLayerView, unknown>>;
    const measure = (saved?.measure ?? {}) as Partial<Record<keyof VttMeasureSettings | 'display' | 'shared', unknown>>;
    // before squares and outline, one or the other
    const squares = typeof measure.squares === 'boolean' ? measure.squares : measure.display !== 'exact';
    const outline = typeof measure.outline === 'boolean' ? measure.outline : measure.display !== 'squares';
    const tokens: Record<string, 'show' | 'hide'> = {};
    if (badges.tokens && typeof badges.tokens === 'object') {
      for (const [id, pick] of Object.entries(badges.tokens as Record<string, unknown>)) {
        if (pick === 'show' || pick === 'hide') tokens[id] = pick;
      }
    }
    const panels: Record<string, VttPanelOffset> = {};
    if (saved?.panels && typeof saved.panels === 'object') {
      for (const [id, offset] of Object.entries(saved.panels as Record<string, Record<string, unknown>>)) {
        const { x, y, width, height } = offset ?? {};
        if (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)) {
          panels[id] = { x, y };
          // a size: both, and above nothing
          if (typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0) {
            panels[id] = { x, y, width, height };
          }
        }
      }
    }
    const defaults = VTT_DEFAULT_VIEW_SETTINGS;
    const dock = (saved?.dock ?? {}) as Partial<Record<keyof VttDockSettings, unknown>>;
    const width = dock.widthRem;
    return {
      profile: typeof profile === 'string' && profile in VTT_PROFILES ? (profile as VttProfileId) : defaults.profile,
      gridLinePx: VTT_GRID_LINE_OPTIONS.includes(line as VttGridLinePx) ? (line as VttGridLinePx) : defaults.gridLinePx,
      badges: {
        mode: VTT_BADGE_MODES.includes(badges.mode as VttBadgeMode) ? (badges.mode as VttBadgeMode) : 'all',
        hiddenGroups: Array.isArray(badges.hiddenGroups)
          ? badges.hiddenGroups.filter((g): g is string => typeof g === 'string')
          : [],
        tokens,
      },
      panels,
      panelOrder: panelIds(saved?.panelOrder),
      dock: {
        panels: [...new Set(panelIds(dock.panels))],
        active: typeof dock.active === 'string' ? dock.active : null,
        // the largest is half the window, which may have changed since: the page caps it
        widthRem:
          typeof width === 'number' && Number.isFinite(width) && width >= VTT_DOCK_WIDTH_REM.min
            ? width
            : defaults.dock.widthRem,
        collapsed: dock.collapsed === true,
      },
      hiddenPanels: panelIds(saved?.hiddenPanels),
      openPanels: panelIds(saved?.openPanels),
      layers: { hidden: panelIds(layers.hidden), hiddenItems: panelIds(layers.hiddenItems) },
      measure: {
        kind: VTT_MEASURE_KINDS.includes(measure.kind as VttMeasureSettings['kind'])
          ? (measure.kind as VttMeasureSettings['kind'])
          : defaults.measure.kind,
        // saved before there were three: shared on or off
        share: VTT_SHARES.includes(measure.share as VttShare)
          ? (measure.share as VttShare)
          : measure.shared === true
            ? 'everyone'
            : 'self',
        sticky: measure.sticky === true,
        squares: squares || !outline,
        outline,
        cover: VTT_COVER_RULES.includes(measure.cover as VttCoverRule) ? (measure.cover as VttCoverRule) : null,
        origin: VTT_SHAPE_ORIGINS.includes(measure.origin as VttShapeOrigin)
          ? (measure.origin as VttShapeOrigin)
          : null,
        explain: measure.explain !== false,
      },
      dragPath: saved?.dragPath === 'smart' ? 'smart' : 'straight',
    };
  }
}

/** The panel order kept with the panels' places in this browser (VTT_PANEL_ORDER), for the table's page */
export function provideVttPanelOrder(): Provider {
  return {
    provide: VTT_PANEL_ORDER,
    useFactory: () => {
      const settings = inject(VttSettingsService);
      return { order: settings.panelOrder, save: (order: readonly string[]) => settings.setPanelOrder(order) };
    },
  };
}
