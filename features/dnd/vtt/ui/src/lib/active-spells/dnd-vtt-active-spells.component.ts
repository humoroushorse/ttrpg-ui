import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { VttPanelHandleDirective, VttPanelMoveComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type ActiveSpell = DndVttModels.Spells.VttActiveSpellSchema;

/** A heading's active spells: a player's (DMs see one a player), or a character's */
export interface DndActiveSpellGroup {
  id: string;
  label: string;
  spells: readonly { spell: ActiveSpell; caster: string }[];
}

/**
 * The active spells the viewer sees: casts waiting to be placed first (Place, Cancel), then those going (End). A
 * player sees their characters'; DMs everyone's, by player
 */
@Component({
  selector: 'lib-dnd-vtt-active-spells',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, VttPanelHandleDirective, VttPanelMoveComponent],
  templateUrl: './dnd-vtt-active-spells.component.html',
  styleUrl: './dnd-vtt-active-spells.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttActiveSpellsComponent {
  readonly waiting = input<readonly { spell: ActiveSpell; caster: string }[]>([]);
  readonly groups = input<readonly DndActiveSpellGroup[]>([]);
  /** the fight shown, for the rounds a spell has left in it */
  readonly encounter = input<DndVttModels.Vtt.VttEncounterSchema | null>(null);
  readonly busy = input(false);
  readonly spellEnd = output<string>();
  readonly spellCancel = output<string>();
  readonly spellPlace = output<string>();
  readonly dismiss = output<void>();

  /** "Kira: 3rd level, concentration, 10 minutes" */
  protected line(item: { spell: ActiveSpell; caster: string }): string {
    const spell = item.spell;
    const parts = [spell.level ? `${DndVttModels.Spells.ordinal(spell.level)} level` : 'cantrip'];
    if (spell.concentration) parts.push('concentration');
    if (spell.cast_round) parts.push(`cast in round ${spell.cast_round}`);
    const left = DndVttModels.Spells.spellRoundsLeft(spell, this.encounter());
    if (left !== null) parts.push(`${left} ${left === 1 ? 'round' : 'rounds'} left`);
    else if (spell.duration) parts.push(`${spell.duration.amount} ${spell.duration.unit}`);
    return `${item.caster}: ${parts.join(', ')}`;
  }
}
