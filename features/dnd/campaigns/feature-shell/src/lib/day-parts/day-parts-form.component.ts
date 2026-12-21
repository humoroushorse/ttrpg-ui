import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { applyEach, form, FormField, maxLength, pattern, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
type DayPart = DndCampaignModels.Campaigns.DayPart;
/** a part as typed: its start as the time field holds it ("05:00"), no role as '' */
interface Row {
  key: number;
  name: string;
  start: string;
  role: '' | DndCampaignModels.Campaigns.DayRole;
}
const QUARTER_HOUR = /^([01]\d|2[0-3]):(00|15|30|45)$/;
const MAX_PARTS = 12;
const toTime = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
const toMinute = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
let nextKey = 0;
const toRow = (part: DayPart): Row => ({
  key: nextKey++,
  name: part.name,
  start: toTime(part.start),
  role: part.role ?? '',
});
/** the rows say these parts: they came back from this form, so its rows (and focus) stay */
const same = (rows: readonly Row[], parts: readonly DayPart[]) =>
  rows.length === parts.length &&
  rows.every(
    (row, i) =>
      row.name.trim() === parts[i].name && toMinute(row.start) === parts[i].start && row.role === (parts[i].role ?? ''),
  );
/**
 * A campaign's parts of the day: each a name, a start in quarter hours and maybe a role (items recharge at the
 * start of the dawn and dusk parts). Controlled: it shows `parts` and emits each change as the whole list; what's
 * wrong across rows (two with one name) is said above them, and the server checks it again.
 */
@Component({
  selector: 'lib-dnd-campaign-day-parts-form',
  imports: [
    FormField,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatTooltipModule,
  ],
  templateUrl: './day-parts-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCampaignDayPartsFormComponent {
  readonly parts = input.required<readonly DayPart[]>();
  /** the defaults, for Back to the default parts */
  readonly defaults = input.required<readonly DayPart[]>();
  readonly partsChange = output<DayPart[]>();
  private readonly confirm = inject(SharedConfirmService);
  protected readonly maxParts = MAX_PARTS;
  protected readonly rows = linkedSignal<readonly DayPart[], Row[]>({
    source: this.parts,
    computation: (parts, previous) => (previous && same(previous.value, parts) ? previous.value : parts.map(toRow)),
  });
  protected readonly partsForm = form(this.rows, (rows) => {
    applyEach(rows, (row) => {
      required(row.name);
      maxLength(row.name, 40);
      required(row.start);
      pattern(row.start, QUARTER_HOUR);
    });
  });
  /** what's wrong across the rows, or worth knowing */
  protected readonly problems = computed(() => {
    const rows = this.rows();
    const out: string[] = [];
    const names = rows.map((row) => row.name.trim().toLowerCase()).filter(Boolean);
    if (new Set(names).size < names.length) out.push('Two parts have the same name.');
    const starts = rows.map((row) => row.start);
    if (new Set(starts).size < starts.length) out.push('Two parts start at the same time.');
    for (const role of ['dawn', 'dusk'] as const)
      if (rows.filter((row) => row.role === role).length > 1) out.push(`Only one part can be ${role}.`);
    if (!rows.some((row) => row.role === 'dawn')) out.push("No part is dawn: items that recharge at dawn won't.");
    return out;
  });
  protected changed(): void {
    if (!this.partsForm().valid()) return;
    this.partsChange.emit(
      this.rows().map((row) => ({
        name: row.name.trim(),
        start: toMinute(row.start),
        ...(row.role ? { role: row.role } : {}),
      })),
    );
  }
  protected add(): void {
    this.rows.update((rows) => [...rows, toRow({ name: '', start: 12 * 60 })]);
  }
  protected remove(key: number): void {
    this.rows.update((rows) => rows.filter((row) => row.key !== key));
    this.changed();
  }
  protected reset(): void {
    this.confirm
      .ask({
        title: 'Go back to the default parts of the day?',
        message: 'Your names, times and roles are replaced by Midnight, Dawn, Morning and the rest.',
        confirm: 'Use the defaults',
        danger: true,
      })
      .subscribe((yes) => {
        if (!yes) return;
        this.rows.set(this.defaults().map(toRow));
        this.changed();
      });
  }
}
