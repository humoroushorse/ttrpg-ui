import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { DndRollSituationComponent } from '@ttrpg-ui/features/dnd/play/ui';
import { DndSheetPlay } from './sheet-play';
import { DndSheetRolls } from './sheet-rolls';

/**
 * The Rolls tab's "Affecting your rolls", for whoever may roll for the character (DndRollSituation), with its End
 * and Always on switches, in a campaign or not
 */
@Component({
  selector: 'lib-dnd-sheet-roll-situation',
  imports: [DndRollSituationComponent],
  templateUrl: './sheet-roll-situation.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetRollSituationComponent {
  protected readonly rolls = inject(DndSheetRolls);
  private readonly play = inject(DndSheetPlay);
  private readonly confirm = inject(SharedConfirmService);
  protected readonly situation = this.rolls.situation;

  constructor() {
    this.rolls.situationWanted.set(true);
  }

  protected end(effectId: string, label: string): void {
    const target = this.rolls.target();
    if (!target?.mayRoll) return;
    this.confirm
      .ask({
        title: `End ${label}?`,
        message: target.campaignId
          ? 'It comes off the character for everyone, at the table too.'
          : 'It comes off the character.',
        confirm: 'End it',
        danger: true,
      })
      .subscribe((yes) => {
        if (yes) this.situation.end(effectId).subscribe(() => this.play.reload());
      });
  }

  /** no question: it's switched back as easily */
  protected setAlwaysOn(spellId: string, on: boolean): void {
    if (this.rolls.target()?.mayRoll) this.situation.setAlwaysOn(spellId, on).subscribe(() => this.rolls.reloadSheet());
  }
}
