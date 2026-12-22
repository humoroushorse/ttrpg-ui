import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { VttPanelToggle } from '@ttrpg-ui/shared/vtt/ui';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndLogSpeaker } from '@ttrpg-ui/features/dnd/vtt/ui';

type Filter = DndCampaignModels.Log.LogFilter;

export const LOG_PANEL = 'log';
/** kept in this browser: the log's filter, and who the viewer speaks as in each campaign */
const FILTER_KEY = 'vtt.log.filter';
const SPEAKING_AS_KEY = 'vtt.log.speaking-as';

/**
 * The log panel's place on the page (docs/vtt/lld-dnd.md, "Campaign log"): open from the toolbar with a count of
 * the messages and whispers that came while it was closed or out of sight, those and others' rolls announced then (the
 * open log is a live region of its own), and the filter and who the viewer speaks as, kept in this browser.
 */
@Injectable()
export class TableLog {
  private readonly store = inject(DndVttTableStore);
  private readonly settings = inject(VttSettingsService);
  private readonly storage = inject(SharedLocalStorageService);
  private readonly announcer = inject(LiveAnnouncer);

  readonly open = computed(() => this.settings.openPanels().includes(LOG_PANEL));
  /** open but out of sight: in the dock behind another tab, or the dock collapsed (TableDock says) */
  readonly covered = signal(false);
  private readonly seen = computed(() => this.open() && !this.covered());
  /** the log's unsent message, kept while the panel is closed, docked or floated (each makes it anew) */
  readonly draft = signal('');
  /** messages and whispers from others since the log was last open */
  readonly unread = signal(0);
  readonly panelToggles = computed<VttPanelToggle[]>(() => [
    { id: LOG_PANEL, label: 'Log', icon: 'forum', shown: this.open(), badge: this.unread() },
  ]);

  /** a player's own characters in the campaign, when they have several to speak as */
  readonly characters = computed<DndLogSpeaker[]>(() => {
    const userId = this.store.userId();
    if (this.store.role() === 'gm' || !userId) return [];
    const own = this.store.characters().filter((c) => c.owner_id === userId);
    return own.length > 1 ? own.map((c) => ({ id: c.id, name: c.name })) : [];
  });
  private readonly chosenSpeakers = signal<Record<string, string>>(
    this.storage.getPersistent<Record<string, string>>(SPEAKING_AS_KEY) ?? {},
  );
  /** null: their own name, or the server's choice for a one-character player */
  readonly speakingAs = computed(() => {
    const chosen = this.chosenSpeakers()[this.store.tableId() ?? ''];
    return this.characters().some((c) => c.id === chosen) ? chosen : null;
  });

  constructor() {
    const saved = this.storage.getPersistent<Filter>(FILTER_KEY);
    if (saved && Array.isArray(saved.kinds)) this.store.setLogFilter(saved);
    effect(() => {
      if (this.seen()) untracked(() => this.unread.set(0));
    });
    effect(() => {
      const entry = this.store.lastLogEntry();
      if (!entry || entry.user_id === this.store.userId()) return;
      untracked(() => {
        if (this.seen()) return;
        if (entry.kind === 'chat') {
          this.unread.update((n) => n + 1);
          const whisper = entry.audience === 'users' ? ' whispers' : '';
          void this.announcer.announce(`${entry.speaker}${whisper}: ${entry.body}`, 'polite');
        } else if (entry.kind === 'rolls') {
          void this.announcer.announce(`${entry.speaker} ${entry.body}`, 'polite');
        }
      });
    });
  }

  setFilter(filter: Filter): void {
    this.storage.setPersistent(FILTER_KEY, filter);
    this.store.setLogFilter(filter);
  }

  /** the dice panel's Open in log: the log, showing rolls */
  openRolls(): void {
    this.setFilter({ kinds: ['rolls'], campaignOnly: false });
    this.settings.setPanelOpen(LOG_PANEL, true);
  }

  setSpeakingAs(characterId: string | null): void {
    const tableId = this.store.tableId();
    if (!tableId) return;
    const chosen = { ...this.chosenSpeakers() };
    if (characterId) chosen[tableId] = characterId;
    else delete chosen[tableId];
    this.chosenSpeakers.set(chosen);
    this.storage.setPersistent(SPEAKING_AS_KEY, chosen);
  }

  send(message: { body: string; recipients: string[]; characterId: string | null; done: (ok: boolean) => void }): void {
    this.store.sendMessage(message.body, message.recipients, message.characterId, message.done);
  }
}
