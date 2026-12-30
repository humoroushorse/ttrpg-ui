import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { logAddDie, type LogAddDie, type LogDamagePick, type LogDamageRoll } from './campaign-log-list.component';
import { DndCampaignLogRollComponent, type LogDamagePicks } from './campaign-log-roll.component';
import { logEntryViews } from './log-entry-view';
type Entry = DndCampaignModels.Log.CampaignLogEntry;
type Grip = DndCampaignModels.Log.RollGrip;
/**
 * One roll's card outside the log (the sheet's "Your last roll"): the log's own card, with its breakdown and an
 * attack's Roll damage
 */
@Component({
  selector: 'lib-dnd-campaign-roll-card',
  imports: [DndCampaignLogRollComponent],
  templateUrl: './campaign-roll-card.component.html',
  styleUrl: './campaign-roll-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCampaignRollCardComponent {
  readonly entry = input.required<Entry>();
  readonly userId = input<string | null>(null);
  readonly members = input<readonly DndCampaignModels.Campaigns.CampaignMember[]>([]);
  readonly dm = input(false);
  /** the grip last used per attack */
  readonly grips = input<Readonly<Record<string, Grip>>>({});
  readonly damageTypes = input<Readonly<Record<string, string>>>({});
  readonly rollDamage = output<LogDamageRoll>();
  readonly damagePicked = output<LogDamagePick>();
  readonly addDie = output<LogAddDie>();
  protected readonly expanded = signal(false);
  protected readonly view = computed(
    () =>
      logEntryViews([this.entry()], {
        deleted: [],
        viewerId: this.userId(),
        members: this.members(),
        dm: this.dm(),
        replies: false,
        dayOf: () => '',
      })[0],
  );
  protected onRollDamage(picks: LogDamagePicks): void {
    const view = this.view();
    if (view?.damage)
      this.rollDamage.emit({ entryId: view.entry.id, attackName: view.damage.attack, ...picks, key: view.damage.key });
  }
  protected onDamagePicked(picks: LogDamagePicks): void {
    const view = this.view();
    if (view?.damage) this.damagePicked.emit({ ...picks, key: view.damage.key });
  }
  protected onAddDie(key: string): void {
    const view = this.view();
    const add = view ? logAddDie(view, key) : null;
    if (add) this.addDie.emit(add);
  }
}
