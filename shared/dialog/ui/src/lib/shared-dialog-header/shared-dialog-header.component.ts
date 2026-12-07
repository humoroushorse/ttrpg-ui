import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

/**
 * A dialog's title and close button, composed into every dialog's template: the title, then a close
 * button with a tooltip and an accessible name. It closes the dialog with no result; a caller that
 * needs a result (a confirmation's false) reads the close as cancel. The dialog's `ariaLabel` names it
 * for assistive technology.
 */
@Component({
  selector: 'lib-shared-dialog-header',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './shared-dialog-header.component.html',
  styleUrl: './shared-dialog-header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharedDialogHeaderComponent {
  private readonly dialogRef = inject(MatDialogRef);

  readonly title = input.required<string>();
  /** the close button's tooltip and accessible name */
  readonly closeLabel = input('Close');

  protected close(): void {
    this.dialogRef.close();
  }
}
