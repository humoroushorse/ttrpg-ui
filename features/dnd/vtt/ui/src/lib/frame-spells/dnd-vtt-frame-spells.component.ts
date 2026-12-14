import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndSlotsChange, DndVttSlotPipsComponent } from '../slot-pips/dnd-vtt-slot-pips.component';
import { DndVttFrameActionsComponent } from '../frame-actions/dnd-vtt-frame-actions.component';

type ActiveSpell = DndVttModels.Spells.VttActiveSpellSchema;
type TurnUse = DndVttModels.Spells.DndTurnUse;

/**
 * A character's spells in its frame: Action, Bonus action and Reaction (each opens what it can do with it), its spell
 * slots as pips, Short and Long rest, and its active spells with End (Place and Cancel while one waits)
 */
@Component({
  selector: 'lib-dnd-vtt-frame-spells',
  imports: [DndVttFrameActionsComponent, DndVttSlotPipsComponent, MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './dnd-vtt-frame-spells.component.html',
  styleUrl: './dnd-vtt-frame-spells.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttFrameSpellsComponent {
  readonly characterId = input.required<string>();
  readonly card = input<DndVttModels.Vtt.VttCharacterCardSchema | null>(null);
  readonly spells = input<readonly ActiveSpell[]>([]);
  /** the fight shown, for the rounds a spell has left in it */
  readonly encounter = input<DndVttModels.Vtt.VttEncounterSchema | null>(null);
  readonly busy = input(false);
  readonly listOpen = output<TurnUse>();
  readonly slotsChange = output<{ characterId: string; slotsUsed: number[] | null; pactSlotsUsed: number | null }>();
  readonly rest = output<{ characterId: string; kind: DndVttModels.Spells.DndRest }>();
  readonly spellEnd = output<string>();
  readonly spellCancel = output<string>();
  readonly spellPlace = output<string>();

  protected readonly ordinal = DndVttModels.Spells.ordinal;
  protected readonly hasSlots = computed(() => {
    const stats = this.card()?.stats;
    return !!stats && ((stats.slots ?? []).some((n) => n > 0) || !!stats.pact_slots);
  });

  protected onSlots(change: DndSlotsChange): void {
    this.slotsChange.emit({ characterId: this.characterId(), ...change });
  }

  /** "3rd level, concentration, 10 minutes"; a waiting one says so */
  protected spellLine(spell: ActiveSpell): string {
    const parts = [spell.level ? `${this.ordinal(spell.level)} level` : 'Cantrip'];
    if (spell.concentration) parts.push('concentration');
    const left = DndVttModels.Spells.spellRoundsLeft(spell, this.encounter());
    if (left !== null) parts.push(`${left} ${left === 1 ? 'round' : 'rounds'} left`);
    else if (spell.duration) parts.push(`${spell.duration.amount} ${spell.duration.unit}`);
    if (spell.slot === 'none' && spell.level > 0) parts.push('no slot');
    if (spell.placement === 'waiting') parts.push('waiting to be placed');
    return parts.join(', ');
  }
}
