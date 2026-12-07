import { ChangeDetectionStrategy, Component, inject, Injectable } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';

export type DndVttDownAnswer = 'remove' | 'delete';

interface DownData {
  name: string;
}

/** A marker in the fight at 0 hit points: keep it, remove it from initiative, or delete its token too */
@Component({
  selector: 'lib-dnd-vtt-down-dialog',
  imports: [MatButtonModule, MatDialogModule, SharedDialogHeaderComponent],
  templateUrl: './dnd-vtt-down-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttDownDialogComponent {
  protected readonly data = inject<DownData>(MAT_DIALOG_DATA);
}

@Injectable({ providedIn: 'root' })
export class DndVttDownDialogService {
  private readonly dialog = inject(MatDialog);

  open(name: string): MatDialogRef<DndVttDownDialogComponent, DndVttDownAnswer> {
    return this.dialog.open<DndVttDownDialogComponent, DownData, DndVttDownAnswer>(DndVttDownDialogComponent, {
      data: { name: name || 'A combatant' },
      width: '30rem',
      maxWidth: '95vw',
      autoFocus: '.dnd-vtt-down-keep',
    });
  }
}
