import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttEffectFormComponent } from '../effect-form/dnd-vtt-effect-form.component';

export interface DndVttAddEffectData {
  casters: readonly { id: string; name: string }[];
  gm: boolean;
  /** the effect goes on something the viewer plays (or they're a DM) */
  own: boolean;
  combatants: readonly { id: string; name: string }[];
  /** what's on it already, as the viewer sees it */
  existing: readonly DndVttModels.Vtt.VttEffectSchema[];
  /** default "Add a status"; "Add a status to 4 tokens" for several */
  title?: string;
}

/**
 * Adding a status, in a dialog so the status panel beside the frame stays a list. The form closes the
 * dialog with its effect; the caller sends it.
 */
@Component({
  selector: 'lib-dnd-vtt-add-effect-dialog',
  imports: [DndVttEffectFormComponent, MatButtonModule, MatDialogModule, MatIconModule, SharedDialogHeaderComponent],
  templateUrl: './dnd-vtt-add-effect-dialog.component.html',
  styleUrl: './dnd-vtt-add-effect-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttAddEffectDialogComponent {
  protected readonly data = inject<DndVttAddEffectData>(MAT_DIALOG_DATA);
  private readonly dialogRef =
    inject<MatDialogRef<DndVttAddEffectDialogComponent, DndVttModels.Vtt.DndEffectFields>>(MatDialogRef);

  protected onAdd(effect: DndVttModels.Vtt.DndEffectFields): void {
    this.dialogRef.close(effect);
  }
}
