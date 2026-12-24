import { inject, Injectable, signal } from '@angular/core';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
/** the side panel's tabs; more come (item and spell search) */
export type SheetPanelTab = 'rolls' | 'log';
/** kept in this browser */
const OPEN_KEY = 'sheet.side-panel.open';
const TAB_KEY = 'sheet.side-panel.tab';
const OPEN_ON_ROLL_KEY = 'sheet.rolls.open-panel';
/**
 * The sheet's side panel, open or not and on which tab, shared by the header's buttons, the panel and the rolls
 * (a roll opens it on Rolls). Provided by the character page.
 */
@Injectable()
export class DndSheetPanel {
  private readonly storage = inject(SharedLocalStorageService);
  readonly open = signal(this.storage.getPersistent<boolean>(OPEN_KEY) === true);
  readonly tab = signal<SheetPanelTab>(
    this.storage.getPersistent<SheetPanelTab>(TAB_KEY) === 'rolls' ? 'rolls' : 'log',
  );
  /** "Open this panel when I roll", on unless turned off */
  readonly openOnRoll = signal(this.storage.getPersistent<boolean>(OPEN_ON_ROLL_KEY) !== false);
  /** set by the page: the panel goes beside the sheet, not over it */
  readonly besideSheet = signal(false);
  setOpen(open: boolean): void {
    this.open.set(open);
    this.storage.setPersistent(OPEN_KEY, open);
  }
  selectTab(tab: SheetPanelTab): void {
    this.tab.set(tab);
    this.storage.setPersistent(TAB_KEY, tab);
  }
  /** a header button: opens the panel on its tab, or closes it when it's showing that tab */
  toggle(tab: SheetPanelTab): void {
    if (this.open() && this.tab() === tab) {
      this.setOpen(false);
      return;
    }
    this.selectTab(tab);
    this.setOpen(true);
  }
  /** after a roll: a closed panel opens on Rolls, unless it would cover the sheet; an open one stays on its tab */
  showRoll(): void {
    if (!this.openOnRoll() || this.open() || !this.besideSheet()) return;
    this.selectTab('rolls');
    this.setOpen(true);
  }
  setOpenOnRoll(open: boolean): void {
    this.openOnRoll.set(open);
    this.storage.setPersistent(OPEN_ON_ROLL_KEY, open);
  }
}
