import { ChangeDetectionStrategy, Component, inject, Injectable } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { SharedDialogHeaderComponent } from '../shared-dialog-header/shared-dialog-header.component';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { map, Observable } from 'rxjs';

/** What a confirmation asks */
export interface SharedConfirmOptions {
  /** the question, as the dialog's title: "Delete Castle Ravenloft?" */
  title: string;
  /** what going ahead does, in a sentence or two */
  message?: string;
  /** the button that goes ahead, named for what it does: "Delete", not "OK" */
  confirm: string;
  /** default "Cancel" */
  cancel?: string;
  /** going ahead loses something (deleting, removing someone): the button is red and Cancel has focus */
  danger?: boolean;
}

/**
 * The dialog `SharedConfirmService.ask` opens. Material's dialog traps focus inside it, closes on Esc,
 * and gives focus back to what opened it.
 */
@Component({
  selector: 'lib-shared-confirm-dialog',
  imports: [MatButtonModule, MatDialogModule, SharedDialogHeaderComponent],
  templateUrl: './shared-confirm-dialog.component.html',
  styleUrl: './shared-confirm-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharedConfirmDialogComponent {
  protected readonly data = inject<SharedConfirmOptions>(MAT_DIALOG_DATA);
}

/**
 * Asks before something happens, in a Material dialog. Use it instead of the browser's `confirm()`,
 * which blocks the page, can't be styled or themed, and that browsers let users silence.
 *
 *     this.confirm.ask({ title: `Delete ${name}?`, confirm: 'Delete', danger: true })
 *       .subscribe((yes) => yes && this.store.delete(id));
 */
@Injectable({ providedIn: 'root' })
export class SharedConfirmService {
  private readonly dialog = inject(MatDialog);

  /** true when the user went ahead; false when they cancelled, pressed Esc or clicked outside */
  ask(options: SharedConfirmOptions): Observable<boolean> {
    return this.dialog
      .open<SharedConfirmDialogComponent, SharedConfirmOptions, boolean>(SharedConfirmDialogComponent, {
        data: options,
        ariaLabel: options.title,
        // read as a question that needs an answer, not as a form
        role: 'alertdialog',
        // on Cancel when going ahead loses something, so Enter doesn't
        autoFocus: options.danger ? '.shared-confirm-cancel' : '.shared-confirm-ok',
        width: '28rem',
        maxWidth: '90vw',
      })
      .afterClosed()
      .pipe(map((yes) => yes === true));
  }
}
