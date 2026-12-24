import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { DndRollSituationApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndRollSituationComponent } from '@ttrpg-ui/features/dnd/sheet/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndSheetRolls } from './sheet-rolls';

/**
 * The Rolls tab's "Affecting your rolls", for whoever may roll for the character (`DndSheetRolls.situation`), with
 * its End and Always on switches, which go through the table's commands.
 * Effects added at the table show the next time it's read: the sheet doesn't follow the table's stream.
 */
@Component({
  selector: 'lib-dnd-sheet-roll-situation',
  imports: [DndRollSituationComponent],
  templateUrl: './sheet-roll-situation.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetRollSituationComponent {
  protected readonly rolls = inject(DndSheetRolls);
  private readonly api = inject(DndRollSituationApiService);
  private readonly confirm = inject(SharedConfirmService);
  private readonly notifications = inject(SharedNotificationService);
  protected readonly ending = signal(false);

  protected readonly situation = this.rolls.situation;
  constructor() {
    this.rolls.situationWanted.set(true);
  }

  protected end(effectId: string, label: string): void {
    const target = this.rolls.target();
    if (!target?.characterId || this.ending()) return;
    const characterId = target.characterId;
    this.confirm
      .ask({
        title: `End ${label}?`,
        message: 'It comes off the character for everyone, at the table too.',
        confirm: 'End it',
        danger: true,
      })
      .subscribe((yes) => {
        if (yes)
          this.send({ type: 'effect.remove', character_id: characterId, effect_id: effectId, command_id: newId() });
      });
  }
  /** an Always on switch, the character's own (no question: it's switched back as easily) */
  protected setAlwaysOn(spellId: string, on: boolean): void {
    const characterId = this.rolls.target()?.characterId;
    if (characterId) this.track(this.api.switchAlwaysOn(characterId, spellId, on), () => this.rolls.reloadSheet());
  }
  private send(body: DndVttModels.Vtt.VttCommandBody): void {
    const campaignId = this.rolls.target()?.campaignId;
    if (campaignId) this.track(this.api.effectCommand(campaignId, body));
  }
  /** one change at a time; the situation read again after it */
  private track(request: Observable<unknown>, done?: () => void): void {
    if (this.ending()) return;
    this.ending.set(true);
    request.subscribe({
      next: () => {
        this.ending.set(false);
        this.rolls.changed.update((n) => n + 1);
        done?.();
      },
      error: (error: unknown) => {
        this.ending.set(false);
        this.notifications.open({ message: getErrorMessage(error), state: 'error' }).subscribe();
      },
    });
  }
}
