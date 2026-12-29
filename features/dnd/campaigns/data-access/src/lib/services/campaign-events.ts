import { inject, Injectable } from '@angular/core';
import { finalize, Observable, retry, share, timer } from 'rxjs';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';

type StreamEvent = DndCampaignModels.Events.CampaignStreamEvent;
/** how long a stream EventSource gave up on waits before opening again */
const REOPEN_MS = 5000;

/**
 * A campaign's stream (GET /campaigns/{id}/events): one EventSource for every view following it (the log, the group
 * inventory, the sheet), closed when the last one stops. The server keeps nothing, so `opened` on each connect means
 * a view reads again what it shows. An EventSource that gives up is opened again.
 */
@Injectable({ providedIn: 'root' })
export class DndCampaignEvents {
  private readonly config = inject(DND_API_CONFIG);
  private readonly streams = new Map<string, Observable<StreamEvent | 'opened'>>();

  of(campaignId: string): Observable<StreamEvent | 'opened'> {
    let stream = this.streams.get(campaignId);
    if (!stream) {
      stream = this.open(campaignId).pipe(
        retry({ delay: () => timer(REOPEN_MS) }),
        finalize(() => this.streams.delete(campaignId)),
        share(),
      );
      this.streams.set(campaignId, stream);
    }
    return stream;
  }

  private open(campaignId: string): Observable<StreamEvent | 'opened'> {
    const base = this.config.appConfig().APP_TTRPG_DND__API_BASE_PATH;
    const url = `${base}/campaigns/${encodeURIComponent(campaignId)}/events`;
    return new Observable<StreamEvent | 'opened'>((subscriber) => {
      const source = new EventSource(url);
      const opened = () => subscriber.next('opened');
      const message = (event: MessageEvent<string>) => {
        try {
          subscriber.next(JSON.parse(event.data) as StreamEvent);
        } catch {
          // a message that doesn't parse says nothing a later read won't
        }
      };
      const failed = () => {
        // CONNECTING: EventSource is retrying on its own; CLOSED: it gave up
        if (source.readyState === EventSource.CLOSED) subscriber.error(new Error('campaign stream closed'));
      };
      source.addEventListener('open', opened);
      for (const type of DndCampaignModels.Events.CAMPAIGN_STREAM_EVENT_TYPES) source.addEventListener(type, message);
      source.addEventListener('error', failed);
      return () => {
        // removed by hand: zone.js can't take a listener's abort signal
        source.removeEventListener('open', opened);
        for (const type of DndCampaignModels.Events.CAMPAIGN_STREAM_EVENT_TYPES)
          source.removeEventListener(type, message);
        source.removeEventListener('error', failed);
        source.close();
      };
    });
  }
}
