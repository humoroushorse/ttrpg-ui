import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedSplitButtonComponent, type SharedSplitButtonGroup } from '@ttrpg-ui/shared/forms/ui';
import { SharedDatePipe } from '@ttrpg-ui/shared/date/util';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { LogEntryView } from './log-entry-view';

type Grip = DndCampaignModels.Log.RollGrip;

const GRIP_LABELS: Record<Grip, string> = { one_handed: 'One-handed', two_handed: 'Two-handed' };

/** what an attack card's Roll damage was picked with */
export interface LogDamagePicks {
  grip: Grip;
  /** one of the card's types; none: the weapon's */
  damageType?: string;
}
const typeLabel = (type: string): string => type.charAt(0).toUpperCase() + type.slice(1);
const GRIP_GROUP: SharedSplitButtonGroup = {
  id: 'grip',
  label: 'Grip',
  options: [
    { value: 'one_handed', label: GRIP_LABELS.one_handed },
    { value: 'two_handed', label: GRIP_LABELS.two_handed },
  ],
};

/**
 * A roll's card in the log: what it was for, each die in a box, the total, a natural 20 or 1 called out, and where
 * each part came from on request. A roll made with real dice shows its expression and the total told, and for a DM
 * what its dice can come to and why a total looks off. An attack's card offers its damage (critical after a natural 20) to whoever rolled
 * it and the DMs, then says what the damage came to. Its own component, with its own styles, so the log list stays
 * under the style budget
 */
@Component({
  selector: 'lib-dnd-campaign-log-roll',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, SharedDatePipe, SharedSplitButtonComponent],
  templateUrl: './campaign-log-roll.component.html',
  styleUrl: './campaign-log-roll.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCampaignLogRollComponent {
  readonly view = input.required<LogEntryView>();
  /** Whether the parts' sources show */
  readonly expanded = input(false);
  /** the grip and damage type last used for this attack */
  readonly grip = input<Grip>('one_handed');
  readonly damageType = input<string | undefined>(undefined);
  readonly toggled = output<void>();
  readonly rollDamage = output<LogDamagePicks>();
  readonly damagePicked = output<LogDamagePicks>();
  /** go to the damage roll's entry */
  readonly showEntry = output<string>();
  /** an offered die's key */
  readonly addDie = output<string>();
  /** a DM's look at what an entered roll's dice can come to */
  protected readonly rangeShown = signal(false);

  private readonly types = computed(() => this.view().damage?.types ?? []);
  protected readonly groups = computed(() => {
    const groups: SharedSplitButtonGroup[] = this.view().damage?.versatile ? [GRIP_GROUP] : [];
    const types = this.types();
    if (types.length > 1)
      groups.push({ id: 'type', label: 'Damage type', options: types.map((t) => ({ value: t, label: typeLabel(t) })) });
    return groups;
  });
  protected readonly gripPicked = linkedSignal(() => this.grip());
  /** the last pick when the card offers it, else the weapon's */
  protected readonly typePicked = linkedSignal(() => {
    const types = this.types();
    const last = this.damageType();
    return last && types.includes(last) ? last : (types[0] ?? '');
  });
  protected readonly picks = computed(() => ({ grip: this.gripPicked(), type: this.typePicked() }));
  protected readonly damageLabel = computed(() => {
    const damage = this.view().damage;
    if (!damage) return '';
    const what = damage.critical ? 'Roll critical damage' : 'Roll damage';
    const how = [
      ...(damage.versatile ? [GRIP_LABELS[this.gripPicked()]] : []),
      ...(this.types().length > 1 ? [typeLabel(this.typePicked())] : []),
    ];
    return how.length ? `${what} (${how.join(', ')})` : what;
  });
  protected pick(group: string, value: string): void {
    if (group === 'grip' && (value === 'one_handed' || value === 'two_handed')) this.gripPicked.set(value);
    else if (group === 'type' && this.types().includes(value)) this.typePicked.set(value);
    else return;
    this.damagePicked.emit(this.damagePicks());
  }
  protected onRollDamage(): void {
    this.rollDamage.emit(this.damagePicks());
  }
  private damagePicks(): LogDamagePicks {
    return {
      grip: this.view().damage?.versatile ? this.gripPicked() : 'one_handed',
      ...(this.types().length > 1 ? { damageType: this.typePicked() } : {}),
    };
  }
}
