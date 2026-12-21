import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Observable, retry, Subject, Subscription, timer } from 'rxjs';
import { SharedTabSyncService } from '@ttrpg-ui/shared/core/data-access';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCampaignInventoryApiService } from './campaign-inventory-api.service';

type Inventory = DndCampaignModels.Inventory.CampaignInventory;
type CampaignEvent = DndCampaignModels.Inventory.CampaignEvent;

/** how long a dropped stream waits before trying again, when EventSource gave up */
const RECONNECT_MS = 5000;

/**
 * One view's group inventory (docs/vtt/lld-dnd.md, "Group inventory"): provided by the component that shows it
 * (the sheet's Inventory tab, the campaign page), which calls connect. It reads the inventory, then again on each
 * campaign event, when the stream reconnects and when the tab comes back; someone else's change is read out. Writes
 * answer with the inventory, shown at once.
 */
@Injectable()
export class DndGroupInventory {
  private readonly api = inject(DndCampaignInventoryApiService);
  private readonly notifications = inject(SharedNotificationService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly tabs = inject(SharedTabSyncService);
  private readonly changes = new Subject<CampaignEvent>();
  /** this tab's writes, so their events aren't read out as someone else's */
  private readonly ownOps = new Set<string>();
  private subscriptions = new Subscription();

  readonly campaignId = signal<string | null>(null);
  readonly inventory = signal<Inventory | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  /** someone else's change (this tab's answer with the inventory): for a view of a character's items to read again */
  readonly othersChanged: Observable<CampaignEvent> = this.changes.asObservable();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.subscriptions.unsubscribe());
  }

  /** Shows this campaign's inventory, live; null stops */
  connect(campaignId: string | null): void {
    if (campaignId === this.campaignId()) return;
    this.subscriptions.unsubscribe();
    this.subscriptions = new Subscription();
    this.campaignId.set(campaignId);
    this.inventory.set(null);
    if (!campaignId) return;
    this.load();
    this.subscriptions.add(
      this.api
        .events(campaignId)
        .pipe(retry({ delay: () => timer(RECONNECT_MS) }))
        .subscribe((event) => (event === 'opened' ? this.load() : this.onEvent(event))),
    );
    this.subscriptions.add(this.tabs.shown().subscribe(() => this.load()));
  }

  load(): void {
    const campaignId = this.campaignId();
    if (!campaignId) return;
    this.loading.set(true);
    this.api.get(campaignId).subscribe({
      next: (inventory) => {
        this.loading.set(false);
        this.error.set(null);
        if (campaignId === this.campaignId()) this.inventory.set(inventory);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.error.set(getErrorMessage(error));
      },
    });
  }

  move(body: DndCampaignModels.Inventory.InventoryMove): Observable<Inventory> {
    return this.write((id, op) => this.api.move(id, body, op));
  }

  moveCoins(body: DndCampaignModels.Inventory.InventoryCoins): Observable<Inventory> {
    return this.write((id, op) => this.api.moveCoins(id, body, op));
  }

  split(body: DndCampaignModels.Inventory.InventorySplit): Observable<Inventory> {
    return this.write((id, op) => this.api.split(id, body, op));
  }

  addToStash(body: DndCampaignModels.Inventory.StashItemFields): Observable<Inventory> {
    return this.write((id, op) => this.api.addToStash(id, body, op));
  }

  updateStashItem(itemId: string, body: DndCampaignModels.Inventory.StashItemFields): Observable<Inventory> {
    return this.write((id, op) => this.api.updateStashItem(id, itemId, body, op));
  }

  removeFromStash(itemId: string): Observable<Inventory> {
    return this.write((id, op) => this.api.removeFromStash(id, itemId, op));
  }

  /**
   * Sends a write, ignoring clicks while one is in flight; the inventory it answers with is shown, and what went
   * wrong is a snackbar. Subscribe for when it's done (the observable completes either way)
   */
  private write(send: (campaignId: string, opId: string) => Observable<Inventory>): Observable<Inventory> {
    return new Observable<Inventory>((subscriber) => {
      const campaignId = this.campaignId();
      if (!campaignId || this.busy()) {
        subscriber.complete();
        return;
      }
      const opId = crypto.randomUUID();
      this.ownOps.add(opId);
      this.busy.set(true);
      return send(campaignId, opId).subscribe({
        next: (inventory) => {
          this.busy.set(false);
          this.inventory.set(inventory);
          subscriber.next(inventory);
          subscriber.complete();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.ownOps.delete(opId);
          this.notifications
            .open({ message: `That didn't go through: ${getErrorMessage(error)}`, state: 'error' })
            .subscribe();
          this.load();
          subscriber.complete();
        },
      });
    });
  }

  private onEvent(event: CampaignEvent): void {
    const own = !!event.op_id && this.ownOps.delete(event.op_id);
    if (own) return;
    this.changes.next(event);
    this.load();
    if (event.message) this.announcer.announce(event.message, 'polite');
  }
}
