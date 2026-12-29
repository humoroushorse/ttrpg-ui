import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { DndCastChoice, DndCastData, DndCastDialogComponent } from './dnd-cast-dialog.component';

/** Opens the cast dialog for a spell of 1st level or higher; emits how to cast it, or nothing */
@Injectable({ providedIn: 'root' })
export class DndCastService {
  private readonly dialog = inject(MatDialog);

  open(data: DndCastData): Observable<DndCastChoice | undefined> {
    return this.dialog
      .open<DndCastDialogComponent, DndCastData, DndCastChoice>(DndCastDialogComponent, {
        data,
        ariaLabel: `Cast ${data.spell.name}`,
        width: '26rem',
        maxWidth: '95vw',
        autoFocus: 'mat-select',
      })
      .afterClosed();
  }
}
