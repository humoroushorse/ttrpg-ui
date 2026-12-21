import { inject, Injectable } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCoinsChoice, DndCoinsData, DndCoinsDialogComponent } from './coins-dialog.component';
import { DndMoveItemChoice, DndMoveItemData, DndMoveItemDialogComponent } from './move-item-dialog.component';
import { DndSplitData, DndSplitDialogComponent } from './split-dialog.component';

const SIZE = { width: '28rem', maxWidth: '95vw', maxHeight: '90vh' };

/** The group inventory's dialogs; each emits what was chosen, or nothing when cancelled */
@Injectable({ providedIn: 'root' })
export class DndInventoryDialogs {
  private readonly dialog = inject(MatDialog);

  moveItem(data: DndMoveItemData): Observable<DndMoveItemChoice | undefined> {
    return this.dialog
      .open<DndMoveItemDialogComponent, DndMoveItemData, DndMoveItemChoice>(DndMoveItemDialogComponent, {
        data,
        ariaLabel: data.title,
        ...SIZE,
      })
      .afterClosed();
  }

  moveCoins(data: DndCoinsData): Observable<DndCoinsChoice | undefined> {
    return this.dialog
      .open<DndCoinsDialogComponent, DndCoinsData, DndCoinsChoice>(DndCoinsDialogComponent, {
        data,
        ariaLabel: data.title,
        ...SIZE,
      })
      .afterClosed();
  }

  split(data: DndSplitData): Observable<DndCampaignModels.Inventory.InventorySplit | undefined> {
    return this.dialog
      .open<DndSplitDialogComponent, DndSplitData, DndCampaignModels.Inventory.InventorySplit>(
        DndSplitDialogComponent,
        { data, ariaLabel: 'Split coins', ...SIZE },
      )
      .afterClosed();
  }
}
