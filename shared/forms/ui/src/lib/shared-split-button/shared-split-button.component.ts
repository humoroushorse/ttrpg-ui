import { ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';

export interface SharedSplitButtonOption {
  value: string;
  label: string;
}

/** One choice the menu holds: a grip, a damage type */
export interface SharedSplitButtonGroup {
  id: string;
  label: string;
  options: readonly SharedSplitButtonOption[];
}

/**
 * A button that acts with the choices picked in its menu: [Roll damage (Two-handed) | ▾]. The main button says the
 * picks, so one click repeats them; the arrow opens the menu, where picking only changes the choice and focus goes
 * back to the main button. With no groups it's a plain button. With an icon the main button is that icon (the label
 * its tooltip and name), for a line of text: [🎲 | ▾] beside a damage number.
 */
@Component({
  selector: 'lib-shared-split-button',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  templateUrl: './shared-split-button.component.html',
  styleUrl: './shared-split-button.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharedSplitButtonComponent {
  /** the main button's text, picks included: "Roll damage (Two-handed)" */
  readonly label = input.required<string>();
  /** the main button as an icon: casino */
  readonly icon = input<string | null>(null);
  /** the arrow's tooltip and name: "Choose the grip" */
  readonly menuLabel = input('Choose');
  readonly groups = input<readonly SharedSplitButtonGroup[]>([]);
  /** each group's pick, by group id */
  readonly picks = input<Readonly<Record<string, string>>>({});
  readonly busy = input(false);
  readonly activated = output<void>();
  readonly picked = output<{ group: string; value: string }>();

  // the elements, not the MatButton on them
  private readonly main = viewChild.required('main', { read: ElementRef<HTMLButtonElement> });
  private readonly arrow = viewChild('arrow', { read: ElementRef<HTMLButtonElement> });
  /** a pick since the menu opened: closing it then goes to the main button, which says the pick */
  private pickedSinceOpen = false;

  protected activate(): void {
    if (!this.busy()) this.activated.emit();
  }

  protected pick(group: string, value: string): void {
    this.pickedSinceOpen = true;
    this.picked.emit({ group, value });
  }

  /** the menu doesn't put focus back itself (matMenuTriggerRestoreFocus off): this does, once it has closed */
  protected menuClosed(): void {
    const target = this.pickedSinceOpen ? this.main() : this.arrow();
    this.pickedSinceOpen = false;
    target?.nativeElement.focus();
  }
}
