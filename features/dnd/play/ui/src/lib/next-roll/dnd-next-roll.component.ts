import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';

@Component({
  selector: 'lib-dnd-next-roll',
  imports: [MatButtonToggleModule],
  template: `
    <mat-button-toggle-group
      hideSingleSelectionIndicator
      [attr.aria-label]="labelledBy() ? null : 'Next roll'"
      [attr.aria-labelledby]="labelledBy()"
      [value]="mode()"
      (change)="mode.set($event.value)"
    >
      <mat-button-toggle value="normal">Normal</mat-button-toggle>
      <mat-button-toggle value="advantage">Advantage</mat-button-toggle>
      <mat-button-toggle value="disadvantage">Disadvantage</mat-button-toggle>
    </mat-button-toggle-group>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndNextRollComponent {
  readonly mode = model<DndCampaignModels.Log.RollMode>('normal');
  readonly labelledBy = input<string | null>(null);
}
