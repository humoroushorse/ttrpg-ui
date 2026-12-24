import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCharacterApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndSheetStatComponent } from '@ttrpg-ui/features/dnd/characters/ui';
import { DndSheetRollButtonComponent } from './sheet-roll-button.component';

type Item = DndCharacterModels.Characters.CharacterItem;
type Attack = DndCharacterModels.Sheet.Attack;

/**
 * The Actions tab's attacks: each equipped weapon's and the Unarmed Strike's numbers (to hit with what makes it up,
 * damage, two-handed, range, properties, mastery), a row each or one table line each when compact; then the weapons
 * carried but not equipped, which its editors equip from here
 */
@Component({
  selector: 'lib-dnd-sheet-attacks',
  imports: [DndSheetRollButtonComponent, DndSheetStatComponent, MatButtonModule],
  templateUrl: './sheet-attacks.component.html',
  styleUrl: './sheet-attacks.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetAttacksComponent {
  readonly character = input.required<DndCharacterModels.Characters.CharacterDetail>();
  readonly sheet = input.required<DndCharacterModels.Sheet.CharacterSheet>();
  readonly canEdit = input(false);
  readonly compact = input(false);

  /** a weapon equipped: the page reads the sheet again */
  readonly changed = output<void>();

  private readonly api = inject(DndCharacterApiService);
  private readonly notifications = inject(SharedNotificationService);
  protected readonly equipping = signal(false);

  /** carried weapons not equipped, so not among the attacks */
  protected readonly unequipped = computed(() =>
    this.character().items.filter(
      (item) => item.category?.toLowerCase() === 'weapon' && !item.equipped && item.quantity > 0,
    ),
  );

  protected itemName(item: Item): string {
    return item.custom_name ?? item.item_name ?? '?';
  }

  /** "Melee, Strength", "Ranged, Dexterity · 80/320 ft" */
  protected kindLine(attack: Attack): string {
    const ability = { str: 'Strength', dex: 'Dexterity' }[attack.ability as 'str' | 'dex'] ?? attack.ability;
    const kind = attack.kind === 'ranged' ? 'Ranged' : 'Melee';
    return [`${kind}, ${ability}`, attack.range ? `${attack.range} ft` : ''].filter(Boolean).join(' · ');
  }

  protected equip(item: Item): void {
    if (this.equipping()) return;
    this.equipping.set(true);
    const character = this.character();
    this.api.updateItem(character.id, item.id, { equipped: true }, character.version).subscribe({
      next: () => {
        this.equipping.set(false);
        this.changed.emit();
      },
      error: (error: unknown) => {
        this.equipping.set(false);
        this.notifications.open({ message: getErrorMessage(error), state: 'error' }).subscribe();
        this.changed.emit();
      },
    });
  }
}
