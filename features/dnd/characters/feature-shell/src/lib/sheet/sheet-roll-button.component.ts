import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedSplitButtonComponent, type SharedSplitButtonGroup } from '@ttrpg-ui/shared/forms/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndSheetRolls } from './sheet-rolls';

const ABILITIES: readonly string[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const typeLabel = (type: string): string => type.charAt(0).toUpperCase() + type.slice(1);

/**
 * A Roll button beside a sheet number: the roll goes to the campaign's log, or with no campaign the character's own.
 * A damage roll with types to pick (True Strike: radiant or the weapon's) is a split button: it rolls the type last
 * picked for the attack (the log's attack cards share it), the arrow changes it. Nothing while the sheet can't roll
 */
@Component({
  selector: 'lib-dnd-sheet-roll-button',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, SharedSplitButtonComponent],
  templateUrl: './sheet-roll-button.component.html',
  styleUrl: './sheet-roll-button.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetRollButtonComponent {
  protected readonly rolls = inject(DndSheetRolls);

  /** what it does: "Roll Stealth check" */
  readonly label = input.required<string>();
  readonly kind = input.required<DndCampaignModels.Log.SheetRollKind>();
  readonly attack = input<DndCharacterModels.Sheet.Attack>();
  /** str to cha */
  readonly ability = input<string>();
  readonly skill = input<string>();
  readonly grip = input<DndCampaignModels.Log.RollGrip>();
  /** a damage roll's: its type and the ones it may be instead */
  private readonly damageRoll = computed(() => this.attack()?.damage_roll);
  protected readonly damageTypes = computed(() => {
    const d = this.damageRoll();
    return this.kind() === 'damage' && d?.types?.length ? [d.type, ...d.types] : [];
  });
  /** what the attack's picks are kept under, as the log's attack cards keep them */
  private readonly key = computed(() => `${this.rolls.target()?.characterId ?? ''}:${this.attack()?.key ?? ''}`);
  protected readonly typePicked = computed(() => {
    const types = this.damageTypes();
    const last = this.rolls.choices.damageTypes()[this.key()];
    return last && types.includes(last) ? last : (types[0] ?? '');
  });
  protected readonly typeGroups = computed<SharedSplitButtonGroup[]>(() => [
    { id: 'type', label: 'Damage type', options: this.damageTypes().map((t) => ({ value: t, label: typeLabel(t) })) },
  ]);
  protected readonly typeLabel = typeLabel;
  protected pickType(value: string): void {
    if (this.damageTypes().includes(value)) this.rolls.choices.rememberType(this.key(), value);
  }
  protected roll(damageType?: string): void {
    const ability = this.ability();
    this.rolls.roll(
      {
        kind: this.kind(),
        attack: this.attack()?.key,
        ability: ability && ABILITIES.includes(ability) ? (ability as DndCampaignModels.Log.RollAbility) : undefined,
        skill: this.skill(),
        grip: this.grip(),
        ...(damageType && damageType !== this.damageRoll()?.type ? { damage_type: damageType } : {}),
      },
      this.attack()?.name,
    );
  }
}
