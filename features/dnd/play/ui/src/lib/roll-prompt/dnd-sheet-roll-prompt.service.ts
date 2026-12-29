import { inject, Injectable } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { DndRollTotalAsked, DndSheetRollTotalComponent } from './dnd-sheet-roll-total.component';

/** The prompt for a roll made with real dice: its total, on the sheet and at the table */
@Injectable({ providedIn: 'root' })
export class DndSheetRollPromptService {
  private readonly dialog = inject(MatDialog);
  /** true once what was told went through, undefined when closed without it */
  openTotal(asked: DndRollTotalAsked): MatDialogRef<DndSheetRollTotalComponent, boolean> {
    return this.dialog.open<DndSheetRollTotalComponent, DndRollTotalAsked, boolean>(DndSheetRollTotalComponent, {
      data: asked,
      width: '26rem',
      maxWidth: '95vw',
      ariaLabel: asked.title,
    });
  }
}
