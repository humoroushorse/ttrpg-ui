import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { VttPanelToggle } from '@ttrpg-ui/shared/vtt/ui';
import { DndRollChoices, DndRollSituationApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { TableLog } from './table-log';
export const ROLLS_PANEL = 'rolls';
/**
 * The table's Rolls panel (docs/rolls-and-panels.md, Q168): what's affecting one character's rolls, and the viewer's
 * choices for its next roll (DndRollChoices, per character, so a DM's skips for one don't go with another's). The character is
 * the selected token's when the viewer may roll for it, else a player's own (the one they speak as, or their only
 * one). Read while the panel is open, again when the character changes (character.updated: an effect on or off, a
 * spent die).
 */
@Injectable()
export class TableRolls {
  private readonly store = inject(DndVttTableStore);
  private readonly settings = inject(VttSettingsService);
  private readonly api = inject(DndRollSituationApiService);
  private readonly confirm = inject(SharedConfirmService);
  private readonly notifications = inject(SharedNotificationService);
  private readonly tableLog = inject(TableLog);
  readonly open = computed(() => this.settings.openPanels().includes(ROLLS_PANEL));
  readonly panelToggles = computed<VttPanelToggle[]>(() => [
    { id: ROLLS_PANEL, label: 'Rolls', icon: 'exposure', shown: this.open() },
  ]);
  private readonly gm = computed(() => this.store.role() === 'gm');
  readonly character = computed<{ id: string; name: string } | null>(() => {
    const userId = this.store.userId();
    const characters = this.store.characters();
    const selectedId = this.store.selected()?.data.characterId;
    const selected = selectedId ? characters.find((c) => c.id === selectedId) : undefined;
    if (selected && (this.gm() || selected.owner_id === userId)) return selected;
    if (this.gm()) return null;
    const own = characters.filter((c) => c.owner_id === userId);
    const speakingAs = this.tableLog.speakingAs();
    return own.find((c) => c.id === speakingAs) ?? (own.length === 1 ? own[0] : null);
  });
  readonly emptyText = computed(() =>
    this.gm()
      ? "Select a character's token to see what affects its rolls."
      : "Select one of your characters' tokens to see what affects its rolls.",
  );
  private readonly choices = inject(DndRollChoices);
  readonly shownChoices = computed(() => this.choices.of(this.character()?.id));
  /** bumped after the character changes (an effect, a condition) or a switch flips */
  private readonly changed = signal(0);
  readonly situation = rxResource({
    params: () => {
      const tableId = this.store.tableId();
      const characterId = this.character()?.id;
      return this.open() && tableId && characterId ? { tableId, characterId, changed: this.changed() } : undefined;
    },
    stream: ({ params }) => this.api.situation(params.tableId, params.characterId),
  });
  constructor() {
    const subscription = this.store.systemFeed.subscribe((event) => {
      if (event.type !== 'system' || event.name !== 'character.updated') return;
      const { character_id: id } = event.payload as DndVttModels.Vtt.VttCharacterUpdatedPayload;
      if (id === this.character()?.id) this.changed.update((n) => n + 1);
    });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }
  toggleUse(key: string): void {
    const character = this.character();
    if (character) this.choices.toggleUse(character.id, key);
  }
  toggleSkip(key: string): void {
    const character = this.character();
    if (character) this.choices.toggleSkip(character.id, key);
  }
  /** End: off the character for everyone */
  end(effectId: string, label: string): void {
    const character = this.character();
    if (!character) return;
    this.confirm
      .ask({
        title: `End ${label}?`,
        message: `It comes off ${character.name} for everyone.`,
        confirm: 'End it',
        danger: true,
      })
      .subscribe((yes) => {
        if (yes) this.store.removeEffect({ character_id: character.id }, effectId);
      });
  }
  /** a switch's request in flight */
  readonly switching = signal(false);
  /** an Always on switch, the character's own */
  setAlwaysOn(spellId: string, on: boolean): void {
    const character = this.character();
    if (!character || this.switching()) return;
    this.switching.set(true);
    this.api.switchAlwaysOn(character.id, spellId, on).subscribe({
      next: () => {
        this.switching.set(false);
        this.changed.update((n) => n + 1);
      },
      error: (error: unknown) => {
        this.switching.set(false);
        this.notifications.open({ message: getErrorMessage(error), state: 'error' }).subscribe();
      },
    });
  }
}
