import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, EMPTY, filter, map, Observable, switchMap, tap, throwError } from 'rxjs';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { DndCharacterPlayApiService, DndOfflineCopies } from '@ttrpg-ui/features/dnd/characters/data-access';
import { SharedPwaService } from '@ttrpg-ui/shared/pwa/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndSheetRollPromptService } from '@ttrpg-ui/features/dnd/play/ui';
import { DndCampaignEvents } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndSheetRolls } from './sheet-rolls';

/** a command the sheet sends for its character (a ping is the map's) */
export type SheetCommand = Exclude<DndVttModels.Vtt.VttCommandBody, { type: 'ping' }>;
type Body = SheetCommand;
type Result = DndVttModels.Vtt.VttCommandResultSchema;
type Card = DndVttModels.Vtt.VttCharacterCardSchema;
type Effect = DndVttModels.Vtt.VttEffectSchema;
type HealthChange = DndVttModels.Vtt.DndHealthChange;

/** Whose play the sheet shows, set by the page */
export interface SheetPlayTarget {
  characterId: string;
  /** null: none, so the play state is the character's own */
  campaignId: string | null;
  /** the viewer is its campaign's DM: the add-status dialog offers "Only the DMs" */
  dm: boolean;
  /** the sheet shows its current level (the one its play state is for) */
  atCurrentLevel: boolean;
}

/**
 * What Undo puts back with no campaign: the change's name for the announcement, and the command that reverses it,
 * or how to build it from the command's answer (an added effect's id). In a campaign the table keeps its own.
 */
export interface SheetChange {
  what: string;
  reverse: Body | ((result: Result) => Body | null);
}

/** an effect as effect.add sends it again */
export function effectFieldsOf(effect: Effect): DndVttModels.Vtt.DndEffectFields {
  return {
    effect_kind: effect.kind,
    ...(effect.condition ? { condition: effect.condition } : { name: effect.name }),
    polarity: effect.polarity,
    key: !!effect.key,
    concentration: !!effect.concentration,
    source_character_id: effect.source_character_id ?? null,
    ...(effect.spell_id ? { spell_id: effect.spell_id } : {}),
    ...(effect.choice ? { choice: effect.choice } : {}),
    ...(effect.feature ? { feature: effect.feature } : {}),
    duration_amount: effect.duration?.amount ?? null,
    duration_unit: effect.duration?.unit ?? 'minutes',
    visibility: effect.visibility,
  };
}

/** "7 damage", "the temporary hit points" */
function healthWhat(change: HealthChange): string {
  if (change.damage !== undefined) return `${change.damage} damage`;
  if (change.heal !== undefined) return `${change.heal} healing`;
  if (change.hp_temp !== undefined) return 'the temporary hit points';
  if (change.exhaustion !== undefined) return 'the exhaustion';
  return 'the death save';
}

/**
 * The character's play on its sheet (DECISIONS.md, "The sheet stands alone"): its card (hit points, effects,
 * exhaustion, slots and uses used, active spells), read again after each change (DndSheetRolls.changed), and one Undo.
 * In a campaign the commands are its table's, so an open table sees them, and Undo is the table's health.undo (the
 * last change in 15 minutes). With none, Undo puts back the last change made on this page, from the command that
 * reverses it, kept until the next change. Provided by the character page.
 */
@Injectable()
export class DndSheetPlay {
  private readonly api = inject(DndCharacterPlayApiService);
  private readonly rolls = inject(DndSheetRolls);
  private readonly notifications = inject(SharedNotificationService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly prompts = inject(DndSheetRollPromptService);
  private readonly copies = inject(DndOfflineCopies);
  private readonly pwa = inject(SharedPwaService);
  private readonly campaignEvents = inject(DndCampaignEvents);

  /** the same values are the same target: the card isn't read again for them */
  readonly target = signal<SheetPlayTarget | null>(null, {
    equal: (a, b) =>
      a === b ||
      (!!a &&
        !!b &&
        a.characterId === b.characterId &&
        a.campaignId === b.campaignId &&
        a.dm === b.dm &&
        a.atCurrentLevel === b.atCurrentLevel),
  });
  /** bumped to read the card again without a change (Refresh, a rest's or a level's reload) */
  private readonly reads = signal(0);
  /** read again after each change: its own commands, a roll (a Bless used up), an effect ended in the Rolls tab */
  private readonly cardResource = rxResource({
    params: () => {
      const characterId = this.target()?.characterId;
      return characterId
        ? { characterId, changed: this.rolls.changed(), reads: this.reads(), revision: this.copies.revision() }
        : undefined;
    },
    stream: ({ params }) => this.copies.withCopy(params.characterId, 'card', this.api.play(params.characterId)),
  });
  /** kept on screen while it's read again */
  private readonly shownCard = linkedSignal<{ value: Card | null; loading: boolean }, Card | null>({
    source: () => ({
      value: this.cardResource.hasValue() ? this.cardResource.value() : null,
      loading: this.cardResource.isLoading(),
    }),
    computation: (source, previous) => source.value ?? (source.loading ? (previous?.value ?? null) : null),
  });
  /** null while it first loads, or when the viewer may not read it (a party member's shared sheet) */
  readonly card = this.shownCard.asReadonly();
  readonly health = computed(() => this.card()?.health ?? null);
  /** the viewer may change its hit points and effects (the card says), at its current level, while online */
  readonly editable = computed(() => !!this.card()?.can_edit && !!this.target()?.atCurrentLevel && this.pwa.online());
  /** a change of the card's (hit points, effects) is on its way */
  readonly busy = signal(false);
  private readonly lastChange = signal<SheetChange | null>(null);
  /** in a campaign the table knows whether there's one; with none, a change made on this page */
  readonly canUndo = computed(() => this.editable() && (!!this.target()?.campaignId || !!this.lastChange()));

  constructor() {
    // a change at the table, in another tab or by a DM: the card and the strip's situation are read again, and on a
    // reconnect (the stream keeps nothing). The first `opened` is the page's own first read
    toObservable(this.target)
      .pipe(
        map((target) =>
          target?.campaignId ? { campaignId: target.campaignId, characterId: target.characterId } : null,
        ),
        distinctUntilChanged((a, b) => a?.campaignId === b?.campaignId && a?.characterId === b?.characterId),
        switchMap((followed) =>
          followed
            ? this.campaignEvents
                .of(followed.campaignId)
                .pipe(
                  filter((event, i) =>
                    event === 'opened'
                      ? i > 0
                      : event.type === 'character.changed' && event.character_ids.includes(followed.characterId),
                  ),
                )
            : EMPTY,
        ),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.rolls.changed.update((n) => n + 1));
  }

  /** the card again (after a rest, a level, a change elsewhere) */
  reload(): void {
    this.reads.update((n) => n + 1);
  }

  /**
   * A command for the character; after it the card and the strip's situation are read again. `change`: what Undo
   * puts back, with no campaign; left out, Undo forgets the last change (it may not reverse cleanly after this one)
   */
  command(body: Body, change: SheetChange | null = null): Observable<Result> {
    const target = this.target();
    if (!target) return throwError(() => new Error('The character is still loading'));
    return this.api.command(target.characterId, { ...body, command_id: newId() }).pipe(
      tap({
        next: (result) => {
          if (!target.campaignId) this.remember(change, result);
          // the strip's situation and the card are read again
          this.rolls.changed.update((n) => n + 1);
        },
        error: () => this.reload(),
      }),
    );
  }

  changeHealth(change: HealthChange): void {
    const characterId = this.target()?.characterId;
    const before = this.health();
    if (!characterId || !before) return;
    const reverse: Body = {
      type: 'health.update',
      character_id: characterId,
      ...(before.hp_current === undefined ? {} : { hp_current: before.hp_current }),
      hp_temp: before.hp_temp ?? 0,
      exhaustion: before.exhaustion,
      ...(before.death_saves
        ? {
            death_successes: before.death_saves.successes,
            death_failures: before.death_saves.failures,
            ...(before.death_saves.stable ? { stable: true } : {}),
          }
        : {}),
    };
    this.run({ type: 'health.update', character_id: characterId, ...change }, { what: healthWhat(change), reverse });
  }

  addEffect(fields: DndVttModels.Vtt.DndEffectFields): void {
    const characterId = this.target()?.characterId;
    if (!characterId) return;
    const had = new Set((this.health()?.effects ?? []).map((e) => e.id));
    const name = fields.name ?? fields.condition ?? 'the effect';
    this.run(
      { type: 'effect.add', character_id: characterId, ...fields },
      {
        what: `adding ${name}`,
        // the new effect is the one the answer has that the card didn't
        reverse: (result) => {
          const added = result.state?.effects.find((e) => !had.has(e.id));
          return added ? { type: 'effect.remove', character_id: characterId, effect_id: added.id } : null;
        },
      },
    );
  }

  removeEffect(effect: Effect): void {
    const characterId = this.target()?.characterId;
    if (!characterId) return;
    this.run(
      { type: 'effect.remove', character_id: characterId, effect_id: effect.id },
      {
        what: `removing ${effect.name}`,
        reverse: { type: 'effect.add', character_id: characterId, ...effectFieldsOf(effect) },
      },
    );
  }

  /** a death save, or the concentration save damage called for; with real dice, its total asked for first */
  rollSave(save: 'death' | 'concentration'): void {
    const characterId = this.target()?.characterId;
    if (!characterId || this.busy()) return;
    const body: Body = {
      type: 'save.roll',
      character_id: characterId,
      save,
      ...this.rolls.choices.request(characterId, true),
    };
    const sent = (result: Result): void => {
      this.rolls.choices.rolled(characterId, true);
      if (result.entry) this.rolls.lastRoll.set(result.entry);
    };
    if (!this.rolls.realDice()) {
      this.busy.set(true);
      this.command(body).subscribe({
        next: (result) => {
          this.busy.set(false);
          sent(result);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.notifications.open({ message: `Couldn't roll: ${getErrorMessage(error)}`, state: 'error' }).subscribe();
        },
      });
      return;
    }
    const dc = this.health()?.concentration_save_dc;
    this.prompts.openTotal({
      title: save === 'death' ? 'Death save' : `Concentration save (DC ${dc ?? '?'})`,
      d20: true,
      save: true,
      send: (entered) => this.command(entered ? { ...body, entered } : body).pipe(tap(sent)),
    });
  }

  /** a dead character back with 1 hit point */
  revive(): void {
    const characterId = this.target()?.characterId;
    if (characterId) this.run({ type: 'health.revive', character_id: characterId }, null, 'Back with 1 hit point');
  }

  /** the table's health.undo in a campaign; with none, the last change made here put back */
  undo(): void {
    const target = this.target();
    if (!target || this.busy()) return;
    if (target.campaignId) {
      this.run({ type: 'health.undo', character_id: target.characterId }, null, 'Last change undone');
      return;
    }
    const last = this.lastChange();
    if (!last || typeof last.reverse === 'function') return;
    this.run(last.reverse, null, `Undone: ${last.what}`);
  }

  /** one change at a time, its failure said in a snackbar */
  private run(body: Body, change: SheetChange | null, done?: string): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.command(body, change).subscribe({
      next: () => {
        this.busy.set(false);
        if (done) this.announcer.announce(done, 'polite');
      },
      error: (error: unknown) => {
        this.busy.set(false);
        const why = getErrorMessage(error);
        this.notifications.open({ message: `That didn't go through: ${why}`, state: 'error' }).subscribe();
      },
    });
  }

  /** the change's reverse, built from the answer when it needs it; null forgets the last one */
  private remember(change: SheetChange | null, result: Result): void {
    if (!change) {
      this.lastChange.set(null);
      return;
    }
    const reverse = typeof change.reverse === 'function' ? change.reverse(result) : change.reverse;
    this.lastChange.set(reverse ? { what: change.what, reverse } : null);
  }
}
