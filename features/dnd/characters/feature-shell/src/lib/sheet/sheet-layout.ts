import { inject, Injectable, signal } from '@angular/core';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';

/** Where a section of the sheet goes: the side column, a tab, or a panel below the tabs */
export type SheetArea = 'side' | 'tab' | 'below';

export type SheetSectionId =
  | 'saves'
  | 'skills'
  | 'proficiencies'
  | 'actions'
  | 'spells'
  | 'inventory'
  | 'features'
  | 'details'
  | 'sharing'
  | 'choices';

export interface SheetSection {
  id: SheetSectionId;
  label: string;
  area: SheetArea;
}

/**
 * The sheet's sections in order, and where each goes. The page renders from this list, so a layout saved per
 * account later (reordered, moved, hidden) only changes the list
 */
export const SHEET_LAYOUT: readonly SheetSection[] = [
  { id: 'saves', label: 'Saving Throws', area: 'side' },
  { id: 'skills', label: 'Skills', area: 'side' },
  { id: 'proficiencies', label: 'Proficiencies', area: 'side' },
  { id: 'actions', label: 'Actions', area: 'tab' },
  { id: 'spells', label: 'Spells', area: 'tab' },
  { id: 'inventory', label: 'Inventory', area: 'tab' },
  { id: 'features', label: 'Features', area: 'tab' },
  { id: 'details', label: 'Details', area: 'below' },
  { id: 'sharing', label: 'Sharing', area: 'below' },
  { id: 'choices', label: 'Choices', area: 'below' },
];

export const sectionsIn = (area: SheetArea): SheetSection[] => SHEET_LAYOUT.filter((s) => s.area === area);

const OPEN_KEY = 'dnd-sheet-panels';
const DENSITY_KEY = 'dnd-sheet-density';

/** Detailed rows with descriptions, or one line each */
export type SheetDensity = 'detailed' | 'compact';

/** How dense the Actions tab and the inventory are, kept per browser; detailed to begin with */
@Injectable({ providedIn: 'root' })
export class DndSheetDensity {
  private readonly storage = inject(SharedLocalStorageService);
  private readonly chosen = signal<Partial<Record<'actions' | 'inventory', SheetDensity>>>(
    this.storage.get(DENSITY_KEY) ?? {},
  );

  of(list: 'actions' | 'inventory'): SheetDensity {
    return this.chosen()[list] ?? 'detailed';
  }

  set(list: 'actions' | 'inventory', density: SheetDensity): void {
    this.chosen.update((all) => ({ ...all, [list]: density }));
    this.storage.set(DENSITY_KEY, this.chosen());
  }
}

/** Which of the sheet's panels are open, kept per browser: the side column's start open, those below closed */
@Injectable({ providedIn: 'root' })
export class DndSheetPanels {
  private readonly storage = inject(SharedLocalStorageService);
  private readonly open = signal<Partial<Record<SheetSectionId, boolean>>>(this.storage.get(OPEN_KEY) ?? {});

  isOpen(section: SheetSection): boolean {
    return this.open()[section.id] ?? section.area === 'side';
  }

  set(section: SheetSection, open: boolean): void {
    if (this.isOpen(section) === open) return;
    this.open.update((all) => ({ ...all, [section.id]: open }));
    this.storage.set(OPEN_KEY, this.open());
  }
}
