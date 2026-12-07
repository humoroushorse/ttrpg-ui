import { computed, inject, Injectable, signal } from '@angular/core';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import {
  VTT_BADGE_MODES,
  VTT_DEFAULT_VIEW_SETTINGS,
  VTT_GRID_LINE_OPTIONS,
  VTT_MAX_TOKEN_BADGES,
  VTT_PROFILES,
  VttBadgeMode,
  VttBadgeView,
  VttGridLinePx,
  VttPanelOffset,
  VttProfile,
  VttProfileId,
  VttViewSettings,
} from '@ttrpg-ui/shared/vtt/models';

// persistent: device settings, kept through logout (which clears the rest of the namespace)
const KEY = 'vtt.settings';

/** a saved list of panel ids; anything else is none */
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
  readonly hiddenPanels = computed(() => this.settings().hiddenPanels);
  readonly openPanels = computed(() => this.settings().openPanels);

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

  resetPanels(): void {
    this.save({ ...this.settings(), panels: {} });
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
    const tokens: Record<string, 'show' | 'hide'> = {};
    if (badges.tokens && typeof badges.tokens === 'object') {
      for (const [id, pick] of Object.entries(badges.tokens as Record<string, unknown>)) {
        if (pick === 'show' || pick === 'hide') tokens[id] = pick;
      }
    }
    const panels: Record<string, VttPanelOffset> = {};
    if (saved?.panels && typeof saved.panels === 'object') {
      for (const [id, offset] of Object.entries(saved.panels as Record<string, Record<string, unknown>>)) {
        const { x, y } = offset ?? {};
        if (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)) {
          panels[id] = { x, y };
        }
      }
    }
    const defaults = VTT_DEFAULT_VIEW_SETTINGS;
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
      hiddenPanels: panelIds(saved?.hiddenPanels),
      openPanels: panelIds(saved?.openPanels),
    };
  }
}
