import { computed, DestroyRef, inject, Injectable } from '@angular/core';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { VttPanelToggle } from '@ttrpg-ui/shared/vtt/ui';
import { DndRollSituation } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { TableLog } from './table-log';
export const ROLLS_PANEL = 'rolls';
/**
 * The table's Rolls panel (docs/rolls-and-panels.md). Its character is the selected token's when the viewer may roll
 * for it, else a player's own (the one they speak as, or their only one).
 */
@Injectable()
export class TableRolls {
  private readonly store = inject(DndVttTableStore);
  private readonly settings = inject(VttSettingsService);
  private readonly confirm = inject(SharedConfirmService);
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
  private readonly rollSituation = inject(DndRollSituation);
  readonly situation = this.rollSituation.situation;
  readonly shownChoices = this.rollSituation.shownChoices;
  readonly switching = this.rollSituation.busy;
  constructor() {
    this.rollSituation.follow(
      computed(() => this.character()?.id ?? null),
      this.open,
    );
    const subscription = this.store.systemFeed.subscribe((event) => {
      if (event.type !== 'system' || event.name !== 'character.updated') return;
      const { character_id: id } = event.payload as DndVttModels.Vtt.VttCharacterUpdatedPayload;
      if (id === this.character()?.id) this.rollSituation.reread();
    });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }
  toggleUse(key: string): void {
    this.rollSituation.toggleUse(key);
  }
  toggleSkip(key: string): void {
    this.rollSituation.toggleSkip(key);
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
        if (yes) this.rollSituation.end(effectId).subscribe();
      });
  }
  setAlwaysOn(spellId: string, on: boolean): void {
    this.rollSituation.setAlwaysOn(spellId, on).subscribe();
  }
}
