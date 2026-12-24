import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { VttPanelToggle } from '@ttrpg-ui/shared/vtt/ui';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { TableAreas } from './table-areas';
import { TableLinks } from './table-links';
import { ACTIVE_SPELLS, TableTurn } from './table-turn';
import { DICE_PANEL, TableDice } from './table-dice';
import { LOG_PANEL, TableLog } from './table-log';
import { ROLLS_PANEL, TableRolls } from './table-rolls';
/** opened from the toolbar and closed until asked for; the turn tracker is shown until hidden instead */
const OPENED = ['token-list', 'layers', ACTIVE_SPELLS, DICE_PANEL, ROLLS_PANEL, LOG_PANEL];
/** Which panels are open: the toolbar's, which it shows and hides, and the page's own; and closing them all at once */
@Injectable()
export class TablePanels {
  private readonly store = inject(DndVttTableStore);
  private readonly settings = inject(VttSettingsService);
  private readonly tableAreas = inject(TableAreas);
  private readonly tableLinks = inject(TableLinks);
  private readonly tableTurn = inject(TableTurn);
  private readonly tableDice = inject(TableDice);
  private readonly tableLog = inject(TableLog);
  private readonly tableRolls = inject(TableRolls);
  readonly trackerShown = computed(() => !this.settings.hiddenPanels().includes('initiative'));
  /** the keyboard's and screen readers' way onto the map; closed until asked for */
  readonly tokenListOpen = computed(() => this.settings.openPanels().includes('token-list'));
  /** each viewer's own: hidden until asked for, and offered only when the scene has areas or links they see */
  readonly layersOpen = computed(
    () => this.tableLinks.layersOffered() && this.settings.openPanels().includes('layers'),
  );
  readonly fighting = computed(() => !!this.store.encounter() || this.store.fightsElsewhere().length > 0);
  readonly gm = computed(() => this.store.role() === 'gm');
  /** the page's own, from the top bar */
  readonly gmOpen = signal(false);
  readonly trayOpen = signal(false);
  /** the selected token's status list, beside its frame (its frame's "Statuses") */
  readonly statusOpen = signal(false);
  /** whether this player has anything to place */
  readonly hasTray = computed(() => {
    const summons = this.store.canSummon() && this.store.mine().length > 0;
    const spells =
      this.store.tableSettings().spell_areas === 'players' ||
      this.tableAreas.spellCasters().length > 0 ||
      this.tableAreas.ownSpellAreas().length > 0;
    return !this.gm() && (this.store.placeable().length > 0 || summons || spells);
  });
  /** the toolbar's show/hide buttons: the turn tracker while there's a fight */
  readonly toggles = computed<VttPanelToggle[]>(() => [
    { id: 'token-list', label: 'Token list', icon: 'format_list_bulleted', shown: this.tokenListOpen() },
    ...(this.tableLinks.layersOffered()
      ? [{ id: 'layers', label: 'Layers', icon: 'layers', shown: this.layersOpen() }]
      : []),
    ...(this.fighting()
      ? [{ id: 'initiative', label: 'Turn tracker', icon: 'format_list_numbered', shown: this.trackerShown() }]
      : []),
    ...this.tableTurn.panelToggles(),
    ...this.tableDice.panelToggles(),
    ...this.tableRolls.panelToggles(),
    ...this.tableLog.panelToggles(),
  ]);
  /** any panel open, the toolbar's or the page's own: Close all panels shows */
  readonly anyOpen = computed(
    () =>
      this.toggles().some((toggle) => toggle.shown) ||
      this.gmOpen() ||
      this.trayOpen() ||
      this.statusOpen() ||
      !!this.store.statBlockId(),
  );
  constructor() {
    // nothing selected (closed, removed, reset): no status panel either, until asked for again
    effect(() => {
      if (this.store.selectedId() === null) untracked(() => this.statusOpen.set(false));
    });
  }
  setShown(id: string, shown: boolean): void {
    if (OPENED.includes(id)) this.settings.setPanelOpen(id, shown);
    else this.settings.setPanelShown(id, shown);
  }
  /** every panel, the toolbar's and the page's own, docked ones too */
  closeAll(): void {
    for (const toggle of this.toggles()) if (toggle.shown) this.setShown(toggle.id, false);
    this.gmOpen.set(false);
    this.trayOpen.set(false);
    this.statusOpen.set(false);
    this.store.closeStatBlock();
  }
}
