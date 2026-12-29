import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DndSheetPanel } from './sheet-panel';
import { DndSheetRolls } from './sheet-rolls';
/** The side panel strip's Rolls tab, its badge how many things change the next rolls */
@Component({
  selector: 'lib-dnd-sheet-rolls-button',
  imports: [MatBadgeModule, MatButtonModule, MatIconModule, MatTooltipModule],
  template: `@if (rolls.enabled()) {
    <button
      mat-icon-button
      type="button"
      [matTooltip]="label()"
      [attr.aria-label]="label()"
      matTooltipPosition="left"
      (click)="panel.toggle('rolls'); opened.emit()"
    >
      <mat-icon [matBadge]="count()" [matBadgeHidden]="!count()" matBadgeSize="small" aria-hidden="true"
        >casino</mat-icon
      >
    </button>
  }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetRollsButtonComponent {
  protected readonly rolls = inject(DndSheetRolls);
  protected readonly panel = inject(DndSheetPanel);
  /** the panel opened from here: the page puts focus in it */
  readonly opened = output<void>();
  protected readonly count = computed(() => this.rolls.situation.count());
  protected readonly label = computed(() => {
    const count = this.count();
    return count ? `Rolls: ${count} affecting your rolls` : 'Rolls';
  });
  constructor() {
    this.rolls.situationWanted.set(true);
  }
}
