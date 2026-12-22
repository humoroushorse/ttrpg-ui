import { inject, Injectable, signal } from '@angular/core';
import { VTT_PANEL_ORDER } from '@ttrpg-ui/shared/vtt/models';

/**
 * Which panel is in front of which, front last: the one pressed or focused comes to the front. Kept where
 * VTT_PANEL_ORDER keeps it (the table page provides both, with the panels' places), else for the page's life. A
 * panel not pressed yet sits under every one that was.
 */
@Injectable({ providedIn: 'root' })
export class VttPanelStack {
  private readonly kept = inject(VTT_PANEL_ORDER, { optional: true });
  private readonly local = signal<readonly string[]>([]);
  private readonly order = this.kept?.order ?? this.local.asReadonly();

  /** the panel's z-index: 1 under the ordered ones, then each in turn */
  layer(id: string): number {
    return this.order().indexOf(id) + 2;
  }

  toFront(id: string): void {
    const order = this.order();
    if (order.at(-1) === id) return;
    const next = [...order.filter((p) => p !== id), id];
    if (this.kept) this.kept.save(next);
    else this.local.set(next);
  }
}
