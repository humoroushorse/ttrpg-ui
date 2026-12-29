import { computed, inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';

type Inventory = DndCampaignModels.Inventory.CampaignInventory;

/**
 * The group inventory's API (docs/vtt/lld-dnd.md, "Group inventory"): the party's stash, its coins and the quest
 * items, and moves between the campaign's characters and the stash. Every write answers with the whole inventory.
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
}
