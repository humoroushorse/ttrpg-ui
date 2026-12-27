import { LiveAnnouncer } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, effect, inject, input, untracked } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/**
 * A thin line across the top of the page while the browser is offline, and the change said to screen readers
 * ("You're offline", "Back online"). The page passes the online signal (SharedPwaService.online).
 */
@Component({
  selector: 'lib-shared-offline-banner',
  imports: [MatIconModule],
  template: `
    @if (!online()) {
      <p class="shared-offline-banner g-text-body-sm g-color-warning m-0">
        <mat-icon inline aria-hidden="true">cloud_off</mat-icon>
        You're offline. Pages you've opened before still show; changes wait until you're back.
      </p>
    }
  `,
  styleUrl: './shared-offline-banner.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharedOfflineBannerComponent {
  readonly online = input.required<boolean>();

  constructor() {
    const announcer = inject(LiveAnnouncer);
    let first = true;
    effect(() => {
      const online = this.online();
      if (first) {
        first = false;
        return;
      }
      untracked(() => void announcer.announce(online ? 'Back online' : "You're offline", 'polite'));
    });
  }
}
