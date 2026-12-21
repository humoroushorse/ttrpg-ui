import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { SharedRichPopupState } from './rich-popup.model';

/**
 * A rich popup's body: the entry itself, wider than a tooltip, scrolling inside only when it's taller than about 60%
 * of the window. In-app links in it are followed through the router; they open no popup of their own
 */
@Component({
  selector: 'lib-shared-rich-popup',
  imports: [MatButtonModule],
  templateUrl: './rich-popup.component.html',
  styleUrl: './rich-popup.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    id: 'shared-rich-popup',
    role: 'dialog',
    '[attr.aria-label]': 'label()',
    '(mouseenter)': 'hovered.emit(true)',
    '(mouseleave)': 'hovered.emit(false)',
    '(click)': 'onClick($event)',
  },
})
export class SharedRichPopupComponent {
  readonly state = input.required<SharedRichPopupState>();
  /** the pointer came in or left, so the popup stays while it's read */
  readonly hovered = output<boolean>();
  /** a link in it was followed */
  readonly followed = output<void>();

  private readonly router = inject(Router);

  protected label(): string {
    const state = this.state();
    return state.status === 'ready' ? state.content.title : 'Loading';
  }

  protected onClick(event: MouseEvent): void {
    const anchor = (event.target as HTMLElement | null)?.closest('a');
    const href = anchor?.getAttribute('href');
    if (!href?.startsWith('/') || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    this.followed.emit();
    this.router.navigateByUrl(href);
  }
}
