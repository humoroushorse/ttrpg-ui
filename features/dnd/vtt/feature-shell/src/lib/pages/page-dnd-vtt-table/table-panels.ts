import { computed, inject, Injectable } from '@angular/core';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { VttPanelToggle } from '@ttrpg-ui/shared/vtt/ui';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { TableLinks } from './table-links';
import { ACTIVE_SPELLS, TableTurn } from './table-turn';
import { DICE_PANEL, TableDice } from './table-dice';
/** opened from the toolbar and closed until asked for; the turn tracker is shown until hidden instead */
const OPENED = ['token-list', 'layers', ACTIVE_SPELLS, DICE_PANEL];
/** The panels the toolbar shows and hides, and closing them all at once */
@Injectable()
export class TablePanels {
  private readonly store = inject(DndVttTableStore);
  private readonly settings = inject(VttSettingsService);
  private readonly tableLinks = inject(TableLinks);
  private readonly tableTurn = inject(TableTurn);
  private readonly tableDice = inject(TableDice);
  readonly trackerShown = computed(() => !this.settings.hiddenPanels().includes('initiative'));
  /** the keyboard's and screen readers' way onto the map; closed until asked for */
  readonly tokenListOpen = computed(() => this.settings.openPanels().includes('token-list'));
  /** each viewer's own: hidden until asked for, and offered only when the scene has areas or links they see */
  readonly layersOpen = computed(
    () => this.tableLinks.layersOffered() && this.settings.openPanels().includes('layers'),
  );
  private readonly fighting = computed(() => !!this.store.encounter() || this.store.fightsElsewhere().length > 0);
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
  ]);
  /** any of the toolbar's panels open */
  readonly anyShown = computed(() => this.toggles().some((toggle) => toggle.shown));
  setShown(id: string, shown: boolean): void {
    if (OPENED.includes(id)) this.settings.setPanelOpen(id, shown);
    else this.settings.setPanelShown(id, shown);
  }
  /** the toolbar's panels; the page closes its own (DM tools, the tray, statuses, the stat block) */
  closeAll(): void {
    for (const toggle of this.toggles()) if (toggle.shown) this.setShown(toggle.id, false);
  }
}
