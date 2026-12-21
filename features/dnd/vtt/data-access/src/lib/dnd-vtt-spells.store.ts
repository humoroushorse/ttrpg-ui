import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, DestroyRef, inject, Signal } from '@angular/core';
import { patchState, signalStoreFeature, type, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { Observable } from 'rxjs';
import { VttRole, VttScene, VttSystemFeed, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndTableSystem } from './dnd-vtt.mapping';
import { tableRequests } from './dnd-vtt-requests';
import { DndVttTransport } from './dnd-vtt.transport';

type ActiveSpell = DndVttModels.Spells.VttActiveSpellSchema;
type Data = DndVttModels.Vtt.DndTokenData;

interface SpellsState {
  /** the campaign's active spells of characters the viewer sees in full, oldest first */
  activeSpells: readonly ActiveSpell[];
  /** a waiting cast to put on the map (a DM's Place in a snackbar); the page starts the cast tool */
  spellToPlace: string | null;
  /** what the last cast from an item spent of it, for the page to tell */
  castItemUse: { characterId: string; item: DndVttModels.Items.VttItemUseSchema } | null;
}

/** The warnings in a command's answer ("Action already used this turn"), as a snackbar */
export function showWarnings(notifications: SharedNotificationService, warnings: readonly string[] | undefined): void {
  if (warnings?.length) notifications.open({ message: `${warnings.join('. ')}.`, state: 'warning' }).subscribe();
}

/** A character's name as the viewer sees it on the scene; else "A character" */
export function characterName(tokens: ReadonlyMap<string, VttToken<Data>>, characterId: string): string {
  for (const t of tokens.values()) if (t.data.characterId === characterId && t.name) return t.name;
  return 'A character';
}

/**
 * Casting and active spells at the table (docs/vtt/lld-dnd.md, "Casting from the sheet and active spells"): casts
 * kept until they end, spell slots, rests. Concentration ending a spell, or someone else ending it, says so in a
 * snackbar; a cast is read out. After withVttTable
 */
export function withDndSpells() {
  return signalStoreFeature(
    {
      state: type<{
        tableId: string | null;
        scene: VttScene | null;
        role: VttRole | null;
        userId: string | null;
        busy: boolean;
      }>(),
      props: type<{ systemFeed: Observable<VttSystemFeed>; tokens: Signal<ReadonlyMap<string, VttToken<Data>>> }>(),
    },
    withState<SpellsState>({ activeSpells: [], spellToPlace: null, castItemUse: null }),
    withComputed((store) => ({
      /** by caster */
      activeSpellsByCharacter: computed(() => {
        const out = new Map<string, ActiveSpell[]>();
        for (const spell of store.activeSpells())
          out.set(spell.character_id, [...(out.get(spell.character_id) ?? []), spell]);
        return out as ReadonlyMap<string, readonly ActiveSpell[]>;
      }),
      waitingSpells: computed(() => store.activeSpells().filter((s) => s.placement === 'waiting')),
    })),
    withMethods((store, transport = inject(DndVttTransport), notifications = inject(SharedNotificationService)) => {
      const { command } = tableRequests(store, transport, notifications);
      const warned = (result: { warnings?: string[] }) => showWarnings(notifications, result.warnings);
      return {
        /** spell.cast; then: once the server took it */
        castSpell(cast: DndVttModels.Spells.DndSpellCast, then?: () => void): void {
          command({ type: 'spell.cast', ...cast }, "Couldn't cast the spell", (result) => {
            warned(result);
            if (result.item) patchState(store, { castItemUse: { characterId: cast.character_id, item: result.item } });
            then?.();
          });
        },
        placeSpell(activeSpellId: string, area: DndVttModels.Spells.DndCastArea): void {
          command({ type: 'spell.place', active_spell_id: activeSpellId, area }, "Couldn't place the spell");
        },
        /** a waiting cast taken back: its slot and the concentration it started too */
        cancelSpell(activeSpellId: string): void {
          command({ type: 'spell.cancel', active_spell_id: activeSpellId }, "Couldn't cancel the spell");
        },
        /** its areas go, and the concentration it held */
        endSpell(activeSpellId: string): void {
          command({ type: 'spell.end', active_spell_id: activeSpellId }, "Couldn't end the spell");
        },
        /** the slots used per level from the 1st, and the pact slots used (the frame's pips) */
        updateSlots(characterId: string, slotsUsed: number[] | null, pactSlotsUsed: number | null): void {
          command(
            {
              type: 'slots.update',
              character_id: characterId,
              ...(slotsUsed ? { slots_used: slotsUsed } : {}),
              ...(pactSlotsUsed === null ? {} : { pact_slots_used: pactSlotsUsed }),
            },
            "Couldn't change the spell slots",
          );
        },
        /** short: pact slots back; long: every slot */
        rest(kind: DndVttModels.Spells.DndRest, characterIds: string[], then?: () => void): void {
          if (!characterIds.length) return;
          command({ type: 'rest', rest: kind, character_ids: characterIds }, "Couldn't rest", () => then?.());
        },
        /** a DM's Place: the page puts the cast tool on it */
        askToPlace(activeSpellId: string): void {
          patchState(store, { spellToPlace: activeSpellId });
        },
        spellPlaced(): void {
          patchState(store, { spellToPlace: null });
        },
      };
    }),
    withHooks({
      onInit(store) {
        const notifications = inject(SharedNotificationService);
        const announcer = inject(LiveAnnouncer);
        const nameOf = (id: string) => characterName(store.tokens(), id);
        const subscription = store.systemFeed.subscribe((event) => {
          if (event.type === 'load') {
            patchState(store, { activeSpells: (event.system as DndTableSystem | null)?.activeSpells ?? [] });
            return;
          }
          const mine = event.actorId === store.userId();
          if (event.name === 'spell.started' || event.name === 'spell.updated') {
            const { spell } = event.payload as DndVttModels.Spells.VttSpellPayload;
            const others = store.activeSpells();
            const at = others.findIndex((s) => s.id === spell.id);
            patchState(store, {
              activeSpells: at < 0 ? [...others, spell] : others.map((s, i) => (i === at ? spell : s)),
            });
            if (event.name === 'spell.updated') return;
            const level = spell.level ? ` at ${DndVttModels.Spells.ordinal(spell.level)} level` : '';
            void announcer.announce(`${nameOf(spell.character_id)} cast ${spell.spell_name}${level}`, 'polite');
            if (spell.placement === 'waiting' && !mine && store.role() === 'gm') {
              notifications
                .open({
                  message: `${nameOf(spell.character_id)} cast ${spell.spell_name}`,
                  actions: [{ label: 'Place' }],
                })
                .subscribe((action) => {
                  if (action === 'Place') patchState(store, { spellToPlace: spell.id });
                });
            }
          } else if (event.name === 'spell.ended') {
            const ended = event.payload as DndVttModels.Spells.VttSpellEndedPayload;
            patchState(store, { activeSpells: store.activeSpells().filter((s) => s.id !== ended.active_spell_id) });
            const who = nameOf(ended.character_id);
            if (ended.reason === 'concentration') {
              notifications.open({ message: `${ended.spell_name} ended: ${who} lost concentration` }).subscribe();
            } else if (ended.reason === 'expired') {
              notifications.open({ message: `${ended.spell_name} ended: its time ran out` }).subscribe();
            } else if (ended.reason === 'ended' && !mine) {
              notifications.open({ message: `${ended.spell_name} ended` }).subscribe();
            } else if (ended.reason !== 'placed') {
              void announcer.announce(
                `${ended.spell_name} ${ended.reason === 'cancelled' ? 'cancelled' : 'ended'}`,
                'polite',
              );
            }
          } else if (event.name === 'spell.instant') {
            const cast = event.payload as DndVttModels.Spells.VttSpellInstantPayload;
            const level = cast.level ? ` at ${DndVttModels.Spells.ordinal(cast.level)} level` : '';
            void announcer.announce(`${nameOf(cast.character_id)} cast ${cast.spell_name}${level}`, 'polite');
          }
        });
        inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
      },
    }),
  );
}
