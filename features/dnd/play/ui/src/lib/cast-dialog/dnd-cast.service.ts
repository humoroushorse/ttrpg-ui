import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable, of } from 'rxjs';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { DndCastChoice, DndCastData, DndCastDialogComponent } from './dnd-cast-dialog.component';

/** Opens the cast dialog for a spell of 1st level or higher; emits how to cast it, or nothing */
@Injectable({ providedIn: 'root' })
export class DndCastService {
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(SharedConfirmService);
  /** a cantrip has no cast dialog to warn in: one that ends the caster's concentration asks first */
  askCantrip(spell: { name: string; concentration: boolean }, concentratingOn: string | null): Observable<boolean> {
    if (!spell.concentration || !concentratingOn || concentratingOn.toLowerCase() === spell.name.toLowerCase()) {
      return of(true);
    }
    return this.confirm.ask({
      title: `Cast ${spell.name}?`,
      message: `Casting ${spell.name} ends your concentration on ${concentratingOn}.`,
      confirm: `Cast ${spell.name}`,
      danger: true,
    });
  }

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
