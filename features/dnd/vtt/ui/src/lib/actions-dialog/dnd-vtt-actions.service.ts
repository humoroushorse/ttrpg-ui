import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { DndVttActionPick, DndVttActionsData, DndVttActionsDialogComponent } from './dnd-vtt-actions-dialog.component';
import { usesLabel } from '@ttrpg-ui/features/dnd/sheet/ui';

/** Opens a character's action, bonus action or reaction list; emits what was picked, or nothing */
@Injectable({ providedIn: 'root' })
export class DndVttActionsService {
  private readonly dialog = inject(MatDialog);

  open(data: DndVttActionsData): Observable<DndVttActionPick | undefined> {
    return this.dialog
      .open<DndVttActionsDialogComponent, DndVttActionsData, DndVttActionPick>(DndVttActionsDialogComponent, {
        data,
        ariaLabel: `${data.characterName}: ${usesLabel(data.uses)}`,
        width: '34rem',
        maxWidth: '95vw',
        maxHeight: '90vh',
        autoFocus: '.dnd-vtt-actions mat-button-toggle button',
      })
      .afterClosed();
  }
}
