import { inject, Injectable, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCampaignLogApiService } from './campaign-log-api.service';

type Entry = DndCampaignModels.Log.CampaignLogEntry;

/**
 * A character's own log, for its sheet's side panel when it has no campaign (DECISIONS.md, "The sheet stands
 * alone"): the rolls made from its sheet, a page at a time. Nothing streams it: whoever shows it calls `refresh`
 * after a roll. Provide it in the component that shows it.
 */
@Injectable()
export class DndCharacterLogFeed {
  private readonly api = inject(DndCampaignLogApiService);
  private readonly notifications = inject(SharedNotificationService);

  /** oldest first, as the log list shows them */
  readonly entries = signal<readonly Entry[]>([]);
  readonly more = signal(false);
  readonly loading = signal(false);

  private characterId: string | null = null;
  private reading: Subscription | null = null;

  /** read the character's log; another character replaces it */
  open(characterId: string): void {
    if (this.characterId === characterId) return;
    this.characterId = characterId;
    this.read();
  }

  /** the entries after the newest shown (a roll just made), or the newest page when they don't fit in one */
  refresh(): void {
    const newest = this.entries().at(-1);
    if (!this.characterId || !newest) {
      this.read();
      return;
    }
    this.api.characterPage(this.characterId, { after: newest.id }).subscribe({
      next: (page) => (page.more ? this.read() : this.add(page.entries)),
      error: (error: unknown) => this.failed('read the log', error),
    });
  }

  /** an entry changed after it was written (a die added after the roll) */
  replace(entry: Entry): void {
    this.entries.set(this.entries().map((e) => (e.id === entry.id ? entry : e)));
  }

  loadOlder(): void {
    const oldest = this.entries()[0];
    if (!this.characterId || !oldest || !this.more() || this.loading()) return;
    this.loading.set(true);
    this.api.characterPage(this.characterId, { before: oldest.id }).subscribe({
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

  private read(): void {
    if (!this.characterId) return;
    this.reading?.unsubscribe();
    this.loading.set(true);
    this.reading = this.api.characterPage(this.characterId).subscribe({
      next: (page) => {
        this.entries.set([...page.entries].reverse());
        this.more.set(page.more);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.failed('read the log', error);
      },
    });
  }

  private add(entries: readonly Entry[]): void {
    const known = new Set(this.entries().map((e) => e.id));
    const fresh = entries.filter((e) => !known.has(e.id));
    if (fresh.length) this.entries.set([...this.entries(), ...fresh].sort((a, b) => a.id.localeCompare(b.id)));
  }

  private failed(what: string, error: unknown): void {
    this.notifications.open({ message: `Couldn't ${what}: ${getErrorMessage(error)}`, state: 'error' }).subscribe();
  }
}
