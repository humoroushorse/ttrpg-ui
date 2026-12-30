import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, from, Observable, of, switchMap, tap, throwError } from 'rxjs';
import { SharedIndexedDb, SharedPwaService } from '@ttrpg-ui/shared/pwa/data-access';
import { OFFLINE_CHARACTERS_KEPT, OFFLINE_ROLLS_KEPT, OfflineCharacter, OfflineRoll } from './offline.model';

type Part = Exclude<keyof OfflineCharacter, 'characterId' | 'savedAt'>;

const CHARACTERS = 'characters';
const ROLLS = 'offline-rolls';

/**
 * The characters opened on this device, kept so their sheets open offline (docs/audit-2026-12.md, part 2e): each
 * part of a character's page as the server last answered it, the 10 most recently saved, and the rolls made offline
 * (the newest 50 a character), which are never sent. Cleared on sign-out (SharedIndexedDb.clearAll).
 */
@Injectable({ providedIn: 'root' })
export class DndOfflineCopies {
  private readonly db = inject(SharedIndexedDb);
  private readonly pwa = inject(SharedPwaService);
  private readonly shown = signal<ReadonlyMap<string, number>>(new Map());
  /** the characters shown from their copy, and when it was saved (ms) */
  readonly shownFromCopy = this.shown.asReadonly();
  /** bumped when another tab changes a copy this one shows, so it's read again */
  readonly revision = signal(0);

  constructor() {
    this.db.notices.pipe(takeUntilDestroyed()).subscribe((notice) => {
      if (!notice.store) {
        this.shown.set(new Map());
        return;
      }
      // only a copy shown here: a tab showing what the server sent would load again, save, and tell the other tab,
      // back and forth for as long as both think they're offline
      const shownHere = notice.key === undefined ? this.shown().size > 0 : this.shown().has(notice.key);
      if (notice.store === CHARACTERS && shownHere) this.revision.update((n) => n + 1);
    });
  }

  /** source$'s answer, saved on its way; with no answer (offline), the part as last saved, if there's one */
  withCopy<K extends Part>(characterId: string, part: K, source$: Observable<NonNullable<OfflineCharacter[K]>>) {
    return source$.pipe(
      tap((value) => {
        this.markFresh(characterId);
        void this.save(characterId, part, value);
      }),
      catchError((error: unknown) => {
        if (!this.unreachable(error)) return throwError(() => error);
        return from(this.db.get<OfflineCharacter>(CHARACTERS, characterId)).pipe(
          switchMap((copy) => {
            const value = copy?.[part];
            if (!copy || value === undefined) return throwError(() => error);
            this.shown.update((map) => new Map(map).set(characterId, copy.savedAt));
            return of(value as NonNullable<OfflineCharacter[K]>);
          }),
        );
      }),
    );
  }

  /** a roll made offline, kept on the device */
  async addRoll(roll: OfflineRoll): Promise<void> {
    await this.db.put(ROLLS, roll);
    const rolls = await this.rolls(roll.characterId);
    await Promise.all(rolls.slice(OFFLINE_ROLLS_KEPT).map((r) => this.db.delete(ROLLS, r.id)));
  }

  /** the character's offline rolls, newest first */
  async rolls(characterId: string): Promise<OfflineRoll[]> {
    const rolls = await this.db.list<OfflineRoll>(ROLLS, { name: 'characterId', value: characterId });
    return rolls.sort((a, b) => b.rolledAt - a.rolledAt);
  }

  /** no answer at all: the browser is offline, or the server can't be reached */
  private unreachable(error: unknown): boolean {
    return (error instanceof HttpErrorResponse && error.status === 0) || !this.pwa.online();
  }

  private markFresh(characterId: string): void {
    if (!this.shown().has(characterId)) return;
    this.shown.update((map) => {
      const next = new Map(map);
      next.delete(characterId);
      return next;
    });
  }

  private async save<K extends Part>(characterId: string, part: K, value: OfflineCharacter[K]): Promise<void> {
    const copy = (await this.db.get<OfflineCharacter>(CHARACTERS, characterId)) ?? { characterId, savedAt: 0 };
    await this.db.put<OfflineCharacter>(CHARACTERS, { ...copy, [part]: value, savedAt: Date.now() });
    const all = await this.db.list<OfflineCharacter>(CHARACTERS);
    const old = all.sort((a, b) => b.savedAt - a.savedAt).slice(OFFLINE_CHARACTERS_KEPT);
    await Promise.all(old.map((c) => this.db.delete(CHARACTERS, c.characterId)));
  }
}
