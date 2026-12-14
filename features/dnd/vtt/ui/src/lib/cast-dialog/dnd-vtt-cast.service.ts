import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { DndVttCastChoice, DndVttCastData, DndVttCastDialogComponent } from './dnd-vtt-cast-dialog.component';

/** Opens the cast dialog for a spell of 1st level or higher; emits how to cast it, or nothing */
@Injectable({ providedIn: 'root' })
export class DndVttCastService {
  private readonly dialog = inject(MatDialog);

  open(data: DndVttCastData): Observable<DndVttCastChoice | undefined> {
    return this.dialog
      .open<DndVttCastDialogComponent, DndVttCastData, DndVttCastChoice>(DndVttCastDialogComponent, {
        data,
        ariaLabel: `Cast ${data.spell.name}`,
        width: '26rem',
        maxWidth: '95vw',
        autoFocus: 'mat-select',
      })
      .afterClosed();
  }
}
