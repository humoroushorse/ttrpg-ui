import { computed, DestroyRef, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { patchState, signalStoreFeature, type, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { Observable, Subscription } from 'rxjs';
import { VttRole, VttSystemFeed } from '@ttrpg-ui/shared/vtt/models';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndCampaignApiService, DndCampaignLogApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttTransport } from './dnd-vtt.transport';

type Entry = DndCampaignModels.Log.CampaignLogEntry;
type Filter = DndCampaignModels.Log.LogFilter;

/** the dice panel's list */
const RECENT_ROLLS = 5;

interface LogState {
  /** what the log shows, oldest first: the newest page and the older ones scrolled up to */
  logEntries: readonly Entry[];
  /** there are older entries than the first */
  logMore: boolean;
  logLoading: boolean;
  logFilter: Filter;
  /** messages deleted while the log was open: they show as "Message deleted" until it reads again */
  logDeleted: readonly string[];
  /** an entry just come in, whatever the filter, for the page to count and announce */
  lastLogEntry: Entry | null;
  /** the dice panel's last rolls the viewer may see, newest first */
  recentRolls: readonly Entry[];
  /** who the viewer's rolls go to */
  rollShare: DndCampaignModels.Log.RollShare;
  /** the campaign's members, for whispers and the names they go to */
  logMembers: readonly DndCampaignModels.Campaigns.CampaignMember[];
}

const LOG_DEFAULT: LogState = {
  logEntries: [],
  logMore: false,
  logLoading: false,
  logFilter: DndCampaignModels.Log.LOG_FILTER_ALL,
  logDeleted: [],
  lastLogEntry: null,
  recentRolls: [],
  rollShare: 'everyone',
  logMembers: [],
};

export function shownBy(filter: Filter, entry: Entry): boolean {
  return (!filter.kinds.length || filter.kinds.includes(entry.kind)) && !(filter.campaignOnly && entry.encounter_id);
}

const isDiceRoll = (entry: Entry) => entry.kind === 'rolls' && entry.payload.source === 'dice';

/** the API's reason, for a notice */
function reason(error: unknown): string {
  const detail = error instanceof HttpErrorResponse ? (error.error as { detail?: string } | null)?.detail : null;
  return detail ? `: ${detail}` : '';
}

/**
 * The campaign log at the table (docs/vtt/lld-dnd.md, "Campaign log"): a page of entries per filter, older pages as
 * the viewer scrolls up, and the table stream's log events. The stream doesn't replay them, so a reconnect reads the
 * entries after the newest. After withVttTable
 */
export function withDndLog() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null; userId: string | null; role: VttRole | null }>(),
      props: type<{ systemFeed: Observable<VttSystemFeed> }>(),
    },
    withState<LogState>(LOG_DEFAULT),
    withComputed((store) => ({
      /** the DMs, first, then the players; not the viewer */
      whisperTo: computed(() =>
        [...store.logMembers()]
          .filter((m) => !m.me)
          .sort(
            (a, b) =>
              Number(b.role === 'dm') - Number(a.role === 'dm') || (a.username ?? '').localeCompare(b.username ?? ''),
          ),
      ),
    })),
    withMethods(
      (
        store,
        api = inject(DndCampaignLogApiService),
        campaigns = inject(DndCampaignApiService),
        notifications = inject(SharedNotificationService),
      ) => {
        const failed = (what: string) => (error: unknown) =>
          notifications.open({ message: `Couldn't ${what}${reason(error)}`, state: 'error' }).subscribe();
        let reading: Subscription | null = null;
        const query = (): DndCampaignModels.Log.CampaignLogQuery => ({
          kinds: store.logFilter().kinds,
          campaignOnly: store.logFilter().campaignOnly,
        });
        /** the newest page again: the filter changed, the log was cleared, or too much was missed */
        const readLog = () => {
          const tableId = store.tableId();
          if (!tableId) return;
          reading?.unsubscribe();
          patchState(store, { logLoading: true });
          reading = api.page(tableId, query()).subscribe({
            next: (page) =>
              patchState(store, {
                logEntries: [...page.entries].reverse(),
                logMore: page.more,
                logLoading: false,
                logDeleted: [],
              }),
            error: (error: unknown) => {
              patchState(store, { logLoading: false });
              failed('read the log')(error);
            },
          });
        };
        const readRecentRolls = (tableId: string) =>
          api.page(tableId, { kinds: ['rolls'], limit: 30 }).subscribe({
            next: (page) => patchState(store, { recentRolls: page.entries.filter(isDiceRoll).slice(0, RECENT_ROLLS) }),
          });
        const upsert = (entry: Entry) => {
          const entries = store.logEntries();
          const at = entries.findIndex((e) => e.id === entry.id);
          if (at >= 0) patchState(store, { logEntries: entries.map((e, i) => (i === at ? entry : e)) });
          else if (shownBy(store.logFilter(), entry))
            patchState(store, { logEntries: [...entries, entry].sort((a, b) => a.id.localeCompare(b.id)) });
        };
        return {
          /** everything the log needs when the table loads: its entries, the dice panel's, settings and members */
          openLog(): void {
            const tableId = store.tableId();
            if (!tableId) return;
            readLog();
            readRecentRolls(tableId);
            api.settings(tableId).subscribe({ next: (s) => patchState(store, { rollShare: s.roll_share }) });
            campaigns
              .getMembers(tableId)
              .subscribe({ next: (list) => patchState(store, { logMembers: list.entities }) });
          },
          /** what came while the stream was away; with a gap too big for a page, the newest page again */
          catchUpLog(): void {
            const tableId = store.tableId();
            const newest = store.logEntries().at(-1);
            if (!tableId) return;
            if (!newest) {
              readLog();
              return;
            }
            api.page(tableId, { ...query(), after: newest.id }).subscribe({
              next: (page) => (page.more ? readLog() : page.entries.forEach(upsert)),
            });
          },
          loadOlderLog(): void {
            const tableId = store.tableId();
            const oldest = store.logEntries()[0];
            if (!tableId || !oldest || !store.logMore() || store.logLoading()) return;
            patchState(store, { logLoading: true });
            api.page(tableId, { ...query(), before: oldest.id }).subscribe({
              next: (page) =>
                patchState(store, {
                  logEntries: [...[...page.entries].reverse(), ...store.logEntries()],
                  logMore: page.more,
                  logLoading: false,
                }),
              error: (error: unknown) => {
                patchState(store, { logLoading: false });
                failed('read older entries')(error);
              },
            });
          },
          setLogFilter(logFilter: Filter): void {
            patchState(store, { logFilter });
            readLog();
          },
          /** a message, or a whisper to recipients; characterId speaks as one of the viewer's characters */
          sendMessage(
            body: string,
            recipients: readonly string[],
            characterId: string | null,
            done?: (ok: boolean) => void,
          ): void {
            const tableId = store.tableId();
            if (!tableId) return;
            const message: DndCampaignModels.Log.CampaignLogMessage = { body, character_id: characterId };
            if (recipients.length) message.recipients = [...recipients];
            api.send(tableId, message, newId()).subscribe({
              next: (entry) => {
                upsert(entry);
                done?.(true);
              },
              error: (error: unknown) => {
                failed('send it')(error);
                done?.(false);
              },
            });
          },
          editMessage(entryId: string, body: string): void {
            const tableId = store.tableId();
            if (tableId) api.edit(tableId, entryId, body).subscribe({ next: upsert, error: failed('edit it') });
          },
          deleteMessage(entryId: string): void {
            const tableId = store.tableId();
            if (!tableId) return;
            api.remove(tableId, entryId).subscribe({
              next: () => patchState(store, { logDeleted: [...store.logDeleted(), entryId] }),
              error: failed('delete it'),
            });
          },
          /** DMs: some or all of the log; the stream's log.cleared reads it again */
          clearLog(clear: DndCampaignModels.Log.CampaignLogClear): void {
            const tableId = store.tableId();
            if (!tableId) return;
            api.clear(tableId, clear).subscribe({
              next: ({ removed }) =>
                notifications
                  .open({ message: removed === 1 ? '1 entry cleared' : `${removed} entries cleared` })
                  .subscribe(),
              error: failed('clear the log'),
            });
          },
          setRollShare(rollShare: DndCampaignModels.Log.RollShare): void {
            const tableId = store.tableId();
            if (!tableId) return;
            const before = store.rollShare();
            patchState(store, { rollShare });
            api.saveSettings(tableId, { roll_share: rollShare }).subscribe({
              error: (error: unknown) => {
                patchState(store, { rollShare: before });
                failed('change who sees your rolls')(error);
              },
            });
          },
          /** a log event from the table's stream, or `opened` */
          receiveLog(event: DndCampaignModels.Log.CampaignLogEvent): void {
            switch (event.type) {
              case 'log.added':
              case 'log.updated': {
                if (!event.entry) return;
                const entry = event.entry;
                const known = store.logEntries().some((e) => e.id === entry.id);
                upsert(entry);
                if (event.type === 'log.added' && !known) patchState(store, { lastLogEntry: entry });
                if (
                  event.type === 'log.added' &&
                  isDiceRoll(entry) &&
                  !store.recentRolls().some((e) => e.id === entry.id)
                )
                  patchState(store, { recentRolls: [entry, ...store.recentRolls()].slice(0, RECENT_ROLLS) });
                return;
              }
              case 'log.removed':
                if (event.entry_id && store.logEntries().some((e) => e.id === event.entry_id))
                  patchState(store, { logDeleted: [...store.logDeleted(), event.entry_id] });
                return;
              case 'log.cleared': {
                readLog();
                const tableId = store.tableId();
                if (tableId) readRecentRolls(tableId);
              }
            }
          },
        };
      },
    ),
    withHooks({
      onInit(store) {
        const transport = inject(DndVttTransport);
        let openedFor: string | null = null;
        let connected = false;
        const loads = store.systemFeed.subscribe((event) => {
          if (event.type !== 'load' || !store.tableId()) return;
          // a table's first load reads the log; later ones (a reconnect, a reset) catch up
          if (openedFor === store.tableId()) {
            store.catchUpLog();
            return;
          }
          openedFor = store.tableId();
          // the filter stays: the page sets the one this browser keeps before the table loads
          patchState(store, { ...LOG_DEFAULT, logFilter: store.logFilter() });
          store.openLog();
        });
        const events = transport.log.subscribe((event) => {
          if (event === 'opened') {
            if (connected) store.catchUpLog();
            connected = true;
            return;
          }
          store.receiveLog(event);
        });
        inject(DestroyRef).onDestroy(() => {
          loads.unsubscribe();
          events.unsubscribe();
        });
      },
    }),
  );
}
