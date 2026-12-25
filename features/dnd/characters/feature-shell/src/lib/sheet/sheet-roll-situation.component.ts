import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { DndCharacterPlayApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndRollSituationComponent } from '@ttrpg-ui/features/dnd/sheet/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndSheetRolls } from './sheet-rolls';

/**
 * The Rolls tab's "Affecting your rolls", for whoever may roll for the character (`DndSheetRolls.situation`), with
 * its End and Always on switches, in a campaign or not. End is the character's command, which in a campaign runs
 * the table's, so an open table sees it. Effects added at the table show the next time it's read: the sheet doesn't
 * follow the table's stream.
 */
@Component({
  selector: 'lib-dnd-sheet-roll-situation',
  imports: [DndRollSituationComponent],
  templateUrl: './sheet-roll-situation.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetRollSituationComponent {
  protected readonly rolls = inject(DndSheetRolls);
  private readonly api = inject(DndCharacterPlayApiService);
  private readonly confirm = inject(SharedConfirmService);
  private readonly notifications = inject(SharedNotificationService);
  protected readonly ending = signal(false);

  protected readonly situation = this.rolls.situation;
  constructor() {
    this.rolls.situationWanted.set(true);
  }

  protected end(effectId: string, label: string): void {
    const target = this.rolls.target();
    if (!target?.mayRoll || this.ending()) return;
    const characterId = target.characterId;
    const message = target.campaignId
      ? 'It comes off the character for everyone, at the table too.'
      : 'It comes off the character.';
    this.confirm
      .ask({
        title: `End ${label}?`,
        message,
        confirm: 'End it',
        danger: true,
      })
      .subscribe((yes) => {
        if (yes)
          this.send(characterId, {
            type: 'effect.remove',
            character_id: characterId,
            effect_id: effectId,
            command_id: newId(),
          });
      });
  }
  /** an Always on switch, the character's own (no question: it's switched back as easily) */
  protected setAlwaysOn(spellId: string, on: boolean): void {
    const target = this.rolls.target();
    const characterId = target?.mayRoll ? target.characterId : null;
    if (characterId) this.track(this.api.switchAlwaysOn(characterId, spellId, on), () => this.rolls.reloadSheet());
  }
  private send(characterId: string, body: DndVttModels.Vtt.VttCommandBody): void {
    this.track(this.api.command(characterId, body));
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
