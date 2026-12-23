import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { toDayString, toLocalDate } from './filter-date';

/**
 * A day field with a date picker. Its own component, like the year field, so the filter can `@defer` both: only date
 * columns need Material's datepicker. The parent's adapter reads a typed day as a local date.
 */
@Component({
  selector: 'lib-shared-table-date-input',
  imports: [MatDatepickerModule, MatFormFieldModule, MatInputModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './shared-table-date-input.component.html',
})
export class SharedTableDateInputComponent {
  readonly label = input.required<string>();

  /** 'YYYY-MM-DD', or '' for none */
  readonly day = input('');

  /** Shown under the field, which turns invalid */
  readonly error = input<string | null>(null);

  /** The picker greys out days outside these */
  readonly min = input<Date | null>(null);

  readonly max = input<Date | null>(null);

  readonly dayChange = output<string>();

  protected readonly date = computed(() => toLocalDate(this.day()));

  protected readonly errorState: ErrorStateMatcher = { isErrorState: () => !!this.error() };

  /** Picked, or typed then committed (blur or Enter) */
  onDateChange(date: Date | null): void {
    this.dayChange.emit(toDayString(date));
  }
}
