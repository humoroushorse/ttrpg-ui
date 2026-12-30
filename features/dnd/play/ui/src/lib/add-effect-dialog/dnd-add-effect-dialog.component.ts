import { ChangeDetectionStrategy, Component, inject, type Signal } from '@angular/core';
import { Observable } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndEffectFormComponent, type DndHeldSpell } from '../effect-form/dnd-effect-form.component';
export interface DndAddEffectData {
  casters: readonly { id: string; name: string; concentratingOn?: string | null }[];
  held?: readonly DndHeldSpell[];
  /** loaded as the dialog opens */
  gives?: Signal<readonly DndCampaignModels.Campaigns.CampaignGive[]>;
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
  selector: 'lib-dnd-add-effect-dialog',
  imports: [DndEffectFormComponent, MatButtonModule, MatDialogModule, MatIconModule, SharedDialogHeaderComponent],
  templateUrl: './dnd-add-effect-dialog.component.html',
  styleUrl: './dnd-add-effect-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndAddEffectDialogComponent {
  protected readonly data = inject<DndAddEffectData>(MAT_DIALOG_DATA);
  private readonly dialogRef =
    inject<MatDialogRef<DndAddEffectDialogComponent, DndVttModels.Vtt.DndEffectFields>>(MatDialogRef);
  protected onAdd(effect: DndVttModels.Vtt.DndEffectFields): void {
    this.dialogRef.close(effect);
  }
}
/** The add-status dialog, as the table and the sheet open it; the effect to add, or undefined when cancelled */
export function openAddEffectDialog(
  dialog: MatDialog,
  data: DndAddEffectData,
): Observable<DndVttModels.Vtt.DndEffectFields | undefined> {
  return dialog
    .open<DndAddEffectDialogComponent, DndAddEffectData, DndVttModels.Vtt.DndEffectFields>(
      DndAddEffectDialogComponent,
      {
        data,
        ariaLabel: data.title ?? 'Add a status',
        width: '34rem',
        maxWidth: '95vw',
        maxHeight: '90vh',
        autoFocus: '.dnd-effect-form button',
      },
    )
    .afterClosed();
}
