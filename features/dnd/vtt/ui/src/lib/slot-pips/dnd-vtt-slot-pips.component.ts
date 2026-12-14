import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

/** One row of pips: a level's slots, or the pact slots */
interface SlotRow {
  /** "1st", or "Pact (3rd)" */
  label: string;
  /** 0 for the pact slots */
  level: number;
  have: number;
  used: number;
  pips: number[];
}

/** What a pip's click sets: the slots used per level from the 1st, or the pact slots used */
export interface DndSlotsChange {
  slotsUsed: number[] | null;
  pactSlotsUsed: number | null;
}

/**
 * A character's spell slots as pips, a row a level (or one level's, `level`), each a toggle button read as "1st-level
 * slot 2 of 4, used"; read-only without `editable`
 */
@Component({
  selector: 'lib-dnd-vtt-slot-pips',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './dnd-vtt-slot-pips.component.html',
  styleUrl: './dnd-vtt-slot-pips.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttSlotPipsComponent {
  readonly card = input<DndVttModels.Vtt.VttCharacterCardSchema | null>(null);
  /** only this level's row (0: the pact slots); null: every row */
  readonly level = input<number | null>(null);
  readonly editable = input(true);
  readonly busy = input(false);
  readonly slotsChange = output<DndSlotsChange>();

  protected readonly rows = computed<SlotRow[]>(() => {
    const card = this.card();
    const stats = card?.stats;
    if (!stats) return [];
    const used = card.health.slots_used ?? [];
    const pips = (n: number) => Array.from({ length: n }, (_, i) => i);
    const ordinal = DndVttModels.Spells.ordinal;
    const rows = (stats.slots ?? []).flatMap((have, i) =>
      have > 0 ? [{ label: ordinal(i + 1), level: i + 1, have, used: used[i] ?? 0, pips: pips(have) }] : [],
    );
    if (stats.pact_slots) {
      const pactLevel = stats.pact_slot_level ?? 1;
      const pact = card.health.pact_slots_used ?? 0;
      rows.push({
        label: `Pact (${ordinal(pactLevel)})`,
        level: 0,
        have: stats.pact_slots,
        used: pact,
        pips: pips(stats.pact_slots),
      });
    }
    const only = this.level();
    return only === null ? rows : rows.filter((r) => r.level === only);
  });

  /** "1st-level slot 2 of 4, used" */
  protected pipLabel(row: SlotRow, pip: number): string {
    const what = row.level ? `${row.label}-level slot` : 'Pact slot';
    return `${what} ${pip + 1} of ${row.have}, ${pip < row.used ? 'used' : 'unused'}`;
  }

  /** a used pip clears it and those after; an unused one marks it and those before */
  protected togglePip(row: SlotRow, pip: number): void {
    const used = pip < row.used ? pip : pip + 1;
    if (!row.level) {
      this.slotsChange.emit({ slotsUsed: null, pactSlotsUsed: used });
      return;
    }
    const all = [...(this.card()?.health.slots_used ?? [])];
    while (all.length < row.level) all.push(0);
    all[row.level - 1] = used;
    while (all.length && all[all.length - 1] === 0) all.pop();
    this.slotsChange.emit({ slotsUsed: all, pactSlotsUsed: null });
  }
}
