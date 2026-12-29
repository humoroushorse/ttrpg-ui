import { computed, inject, Injectable, signal, type Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { DndCharacterPlayApiService } from '../services/character-play-api.service';
import { DndOfflineCopies } from '../offline/offline-copies.service';
import { DndRollChoices } from './roll-choices';

/** "Affecting your rolls" for one character. Provided by the page, next to DndRollChoices. */
@Injectable()
export class DndRollSituation {
  private readonly api = inject(DndCharacterPlayApiService);
  private readonly copies = inject(DndOfflineCopies);
  private readonly notifications = inject(SharedNotificationService);
  private readonly choices = inject(DndRollChoices);

  private readonly followed = signal<{
    characterId: Signal<string | null>;
    wanted: Signal<boolean>;
    changes?: Signal<unknown>;
  } | null>(null);
  private readonly characterId = computed(() => this.followed()?.characterId() ?? null);
  private readonly reads = signal(0);
  readonly situation = rxResource({
    params: () => {
      const characterId = this.characterId();
      const followed = this.followed();
      return characterId && followed?.wanted()
        ? { characterId, reads: this.reads(), changes: followed.changes?.() }
        : undefined;
    },
    stream: ({ params }) =>
      this.copies.withCopy(params.characterId, 'situation', this.api.situation(params.characterId)),
  });
  /** exhaustion is one of the modes */
  readonly count = computed(() => {
    if (!this.situation.hasValue()) return 0;
    const situation = this.situation.value();
    return situation.bonuses.length + situation.modes.length;
  });
  readonly shownChoices = computed(() => this.choices.of(this.characterId()));
  /** one End or switch at a time */
  readonly busy = signal(false);

  /** it's read only while `wanted`; `changes` is anything the page wants it read again on */
  follow(characterId: Signal<string | null>, wanted: Signal<boolean>, changes?: Signal<unknown>): void {
    this.followed.set({ characterId, wanted, changes });
  }
  reread(): void {
    this.reads.update((n) => n + 1);
  }
  toggleUse(key: string): void {
    const characterId = this.characterId();
    if (characterId) this.choices.toggleUse(characterId, key);
  }
  toggleSkip(key: string): void {
    const characterId = this.characterId();
    if (characterId) this.choices.toggleSkip(characterId, key);
  }
  /** the caller has asked first */
  end(effectId: string): Observable<void> {
    return this.change((characterId) =>
      this.api.command(characterId, {
        type: 'effect.remove',
        character_id: characterId,
        effect_id: effectId,
        command_id: newId(),
      }),
    );
  }
  setAlwaysOn(spellId: string, on: boolean): Observable<void> {
    return this.change((characterId) => this.api.switchAlwaysOn(characterId, spellId, on));
  }

  /** errors end in a snackbar and emit nothing */
  private change(send: (characterId: string) => Observable<unknown>): Observable<void> {
    return new Observable<void>((subscriber) => {
      const characterId = this.characterId();
      if (!characterId || this.busy()) {
        subscriber.complete();
        return;
      }
      this.busy.set(true);
      return send(characterId).subscribe({
        next: () => {
          this.busy.set(false);
          this.reread();
          subscriber.next();
          subscriber.complete();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.notifications.open({ message: getErrorMessage(error), state: 'error' }).subscribe();
          subscriber.complete();
        },
      });
    });
  }
}
