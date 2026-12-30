import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { VttPanelDirective, VttPanelHandleDirective, VttPanelMoveComponent } from '../vtt-panel/vtt-panel.directive';

/**
 * Every table panel's shell, so they look and work alike: a header that stays put (the title, the panel's own
 * buttons, Move, Close, in that order) and is what the panel is dragged by, a body that scrolls, a footer that
 * stays put when there is one, and a grip in the corner to resize it (double-click: its own size again). The
 * panel's content goes in the body; `[panelTitle]` replaces the title, and `[panelActions]` and `[panelFooter]` fill
 * their places (`<ng-container ngProjectAs="[panelActions]">`). A panel the page's dock takes has Dock (Float once
 * docked) before Move; docked, it has no Move or grip, no corners or shadow of its own, and no `title` (the tab says it; a
 * `[panelTitle]` stays, as it says more: the monster, the round).
 */
@Component({
  selector: 'lib-vtt-panel-frame',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, VttPanelHandleDirective, VttPanelMoveComponent],
  templateUrl: './vtt-panel-frame.component.html',
  styleUrl: './vtt-panel-frame.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VttPanelFrameComponent {
  /** the panel's name for screen readers */
  readonly label = input.required<string>();
  /** the header's h3; none when the panel puts its own in [panelTitle] */
  readonly title = input<string | null>(null);
  /** Close's tooltip and name ("Close dice"); null: no Close */
  readonly closeLabel = input<string | null>(null);
  /** false where the panel isn't one the viewer moves (a token's card inside another panel) */
  readonly movable = input(true);
  readonly dismiss = output<void>();
  /** the panel it frames, for its grip; none when it's shown inside something else */
  protected readonly panel = inject(VttPanelDirective, { optional: true });
  /**
   * A tab group's scroll arrows take focus on their first click (tabindex -1), and the browser scrolls the panel's
   * body sideways to show the arrow: the whole panel seemed to jump. Their own mousedown still scrolls the tabs.
   */
  protected keepTabArrowsUnfocused(event: MouseEvent): void {
    if ((event.target as Element | null)?.closest('.mat-mdc-tab-header-pagination')) event.preventDefault();
  }
}
