import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subscription } from 'rxjs';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCampaignApiService } from './campaigns-api.service';
import { DndCampaignLogApiService } from './campaign-log-api.service';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';

type Entry = DndCampaignModels.Log.CampaignLogEntry;
type Filter = DndCampaignModels.Log.LogFilter;
type LogEvent = DndCampaignModels.Log.CampaignLogEvent;

/**
 * A campaign's log away from the table (the sheet's side panel; docs/vtt/lld-dnd.md, "Campaign log"): its campaign
 * entries a page at a time, live from the campaign's stream, with the viewer's own edits and deletes. The stream keeps
 * nothing, so a reconnect reads the entries after the newest. Provide it in the component that shows it.
 */
@Injectable()
export class DndCampaignLogFeed {
  private readonly api = inject(DndCampaignLogApiService);
  private readonly campaigns = inject(DndCampaignApiService);
  private readonly notifications = inject(SharedNotificationService);
  private readonly config = inject(DND_API_CONFIG);

  /** oldest first */
  readonly entries = signal<readonly Entry[]>([]);
  readonly more = signal(false);
  readonly loading = signal(false);
  readonly deleted = signal<readonly string[]>([]);
  /** what shows, always outside fights: a fight's entries are the table's */
  readonly filter = signal<Filter>({ kinds: [], campaignOnly: true });
  readonly members = signal<readonly DndCampaignModels.Campaigns.CampaignMember[]>([]);
  readonly userId = computed(() => this.members().find((m) => m.me)?.user_id ?? null);
  readonly dm = computed(() => this.members().find((m) => m.me)?.role === 'dm');

  private campaignId: string | null = null;
  private reading: Subscription | null = null;
  private stream: Subscription | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.close());
  }

  /** read the campaign's log and follow it; another campaign replaces it */
  open(campaignId: string): void {
    if (this.campaignId === campaignId) return;
    this.close();
    this.campaignId = campaignId;
    this.read();
    this.campaigns.getMembers(campaignId).subscribe({ next: (list) => this.members.set(list.entities) });
    let connected = false;
    this.stream = this.events(campaignId).subscribe({
      next: (event) => {
        if (event !== 'opened') this.receive(event);
        else if (connected) this.catchUp();
        connected = true;
      },
    });
  }

  close(): void {
    this.reading?.unsubscribe();
    this.stream?.unsubscribe();
    this.campaignId = null;
  }

  setFilter(filter: Filter): void {
    this.filter.set({ ...filter, campaignOnly: true });
    this.read();
  }

  loadOlder(): void {
    const oldest = this.entries()[0];
    if (!this.campaignId || !oldest || !this.more() || this.loading()) return;
    this.loading.set(true);
    this.api.page(this.campaignId, { ...this.query(), before: oldest.id }).subscribe({
      next: (page) => {
        this.entries.set([...[...page.entries].reverse(), ...this.entries()]);
        this.more.set(page.more);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.failed('read older entries', error);
      },
    });
  }

  edit(entryId: string, body: string): void {
    if (!this.campaignId) return;
    this.api.edit(this.campaignId, entryId, body).subscribe({
      next: (entry) => this.upsert(entry),
      error: (error: unknown) => this.failed('edit it', error),
    });
  }

  remove(entryId: string): void {
    if (!this.campaignId) return;
    this.api.remove(this.campaignId, entryId).subscribe({
      next: () => this.deleted.update((ids) => [...ids, entryId]),
      error: (error: unknown) => this.failed('delete it', error),
    });
  }

  private query(): DndCampaignModels.Log.CampaignLogQuery {
    return { kinds: this.filter().kinds, campaignOnly: true };
  }

  private read(): void {
    if (!this.campaignId) return;
    this.reading?.unsubscribe();
    this.loading.set(true);
    this.reading = this.api.page(this.campaignId, this.query()).subscribe({
      next: (page) => {
        this.entries.set([...page.entries].reverse());
        this.more.set(page.more);
        this.deleted.set([]);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.failed('read the log', error);
      },
    });
  }

  private catchUp(): void {
    const newest = this.entries().at(-1);
    if (!this.campaignId || !newest) {
      this.read();
      return;
    }
    this.api.page(this.campaignId, { ...this.query(), after: newest.id }).subscribe({
      next: (page) => (page.more ? this.read() : page.entries.forEach((e) => this.upsert(e))),
    });
  }

  private upsert(entry: Entry): void {
    const entries = this.entries();
    const at = entries.findIndex((e) => e.id === entry.id);
    const filter = this.filter();
    if (at >= 0) this.entries.set(entries.map((e, i) => (i === at ? entry : e)));
    else if ((!filter.kinds.length || filter.kinds.includes(entry.kind)) && !entry.encounter_id)
      this.entries.set([...entries, entry].sort((a, b) => a.id.localeCompare(b.id)));
  }

  private receive(event: LogEvent): void {
    if ((event.type === 'log.added' || event.type === 'log.updated') && event.entry) this.upsert(event.entry);
    else if (event.type === 'log.removed' && event.entry_id) {
      const id = event.entry_id;
      if (this.entries().some((e) => e.id === id)) this.deleted.update((ids) => [...ids, id]);
    } else if (event.type === 'log.cleared') this.read();
  }

  /** the campaign's stream, its log events only; `opened` each time it connects */
  private events(campaignId: string): Observable<LogEvent | 'opened'> {
    const base = this.config.appConfig().APP_TTRPG_DND__API_BASE_PATH;
    const url = `${base}/campaigns/${encodeURIComponent(campaignId)}/events`;
    return new Observable<LogEvent | 'opened'>((subscriber) => {
      const source = new EventSource(url);
      const opened = () => subscriber.next('opened');
      const message = (event: MessageEvent<string>) => {
        try {
          subscriber.next(JSON.parse(event.data) as LogEvent);
        } catch {
          // the next page read catches it up
        }
      };
      source.addEventListener('open', opened);
      for (const type of DndCampaignModels.Log.LOG_EVENT_TYPES) source.addEventListener(type, message);
      return () => {
        source.removeEventListener('open', opened);
        for (const type of DndCampaignModels.Log.LOG_EVENT_TYPES) source.removeEventListener(type, message);
        source.close();
      };
    });
  }

  private failed(what: string, error: unknown): void {
    const detail = error instanceof HttpErrorResponse ? (error.error as { detail?: string } | null)?.detail : null;
    this.notifications.open({ message: `Couldn't ${what}${detail ? `: ${detail}` : ''}`, state: 'error' }).subscribe();
  }
}
