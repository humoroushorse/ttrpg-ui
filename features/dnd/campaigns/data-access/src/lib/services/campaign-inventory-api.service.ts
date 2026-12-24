import { computed, inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';

type Inventory = DndCampaignModels.Inventory.CampaignInventory;
type CampaignEvent = DndCampaignModels.Inventory.CampaignEvent;

/**
 * The group inventory's API (docs/vtt/lld-dnd.md, "Group inventory"): the party's stash, its coins and the quest
 * items, moves between the campaign's characters and the stash, and the campaign's own event stream. Every write
 * answers with the whole inventory.
 */
@Injectable({ providedIn: 'root' })
export class DndCampaignInventoryApiService {
  private readonly config = inject(DND_API_CONFIG);
  private readonly http = inject(HttpClient);
  private readonly url = computed(() => `${this.config.appConfig().APP_TTRPG_DND__API_BASE_PATH}/campaigns`);

  /** opId: the write's Op-Id, so a retry isn't applied twice and the campaign stream names it */
  private headers(opId: string) {
    return { headers: { 'Op-Id': opId } };
  }

  private inventoryUrl(campaignId: string): string {
    return `${this.url()}/${encodeURIComponent(campaignId)}/inventory`;
  }

  get(campaignId: string): Observable<Inventory> {
    return this.http.get<Inventory>(this.inventoryUrl(campaignId));
  }

  addToStash(
    campaignId: string,
    body: DndCampaignModels.Inventory.StashItemFields,
    opId: string,
  ): Observable<Inventory> {
    return this.http.post<Inventory>(`${this.inventoryUrl(campaignId)}/items`, body, this.headers(opId));
  }

  updateStashItem(
    campaignId: string,
    itemId: string,
    body: DndCampaignModels.Inventory.StashItemFields,
    opId: string,
  ): Observable<Inventory> {
    return this.http.patch<Inventory>(
      `${this.inventoryUrl(campaignId)}/items/${encodeURIComponent(itemId)}`,
      body,
      this.headers(opId),
    );
  }

  removeFromStash(campaignId: string, itemId: string, opId: string): Observable<Inventory> {
    return this.http.delete<Inventory>(
      `${this.inventoryUrl(campaignId)}/items/${encodeURIComponent(itemId)}`,
      this.headers(opId),
    );
  }

  move(campaignId: string, body: DndCampaignModels.Inventory.InventoryMove, opId: string): Observable<Inventory> {
    return this.http.post<Inventory>(`${this.inventoryUrl(campaignId)}/moves`, body, this.headers(opId));
  }

  moveCoins(campaignId: string, body: DndCampaignModels.Inventory.InventoryCoins, opId: string): Observable<Inventory> {
    return this.http.post<Inventory>(`${this.inventoryUrl(campaignId)}/coins`, body, this.headers(opId));
  }

  split(campaignId: string, body: DndCampaignModels.Inventory.InventorySplit, opId: string): Observable<Inventory> {
    return this.http.post<Inventory>(`${this.inventoryUrl(campaignId)}/split`, body, this.headers(opId));
  }

  /**
   * The campaign's stream: one EventSource, which reconnects by itself after a drop. The server keeps nothing, so a
   * reconnect (`opened`) means a view reads again what it shows; an HTTP error ends the observable.
   */
  events(campaignId: string): Observable<CampaignEvent | 'opened'> {
    const url = `${this.url()}/${encodeURIComponent(campaignId)}/events`;
    return new Observable<CampaignEvent | 'opened'>((subscriber) => {
      const source = new EventSource(url);
      const opened = () => subscriber.next('opened');
      const message = (event: MessageEvent<string>) => {
        try {
          subscriber.next(JSON.parse(event.data) as CampaignEvent);
        } catch {
          // a message that doesn't parse says nothing a later read won't
        }
      };
      const failed = () => {
        // CONNECTING: EventSource is retrying on its own; CLOSED: it gave up
        if (source.readyState === EventSource.CLOSED) subscriber.error(new Error('campaign stream closed'));
      };
      source.addEventListener('open', opened);
      for (const type of DndCampaignModels.Inventory.CAMPAIGN_EVENT_TYPES) source.addEventListener(type, message);
      source.addEventListener('error', failed);
      return () => {
        // removed by hand: zone.js can't take a listener's abort signal
        source.removeEventListener('open', opened);
        for (const type of DndCampaignModels.Inventory.CAMPAIGN_EVENT_TYPES) source.removeEventListener(type, message);
        source.removeEventListener('error', failed);
        source.close();
      };
    });
  }
}
