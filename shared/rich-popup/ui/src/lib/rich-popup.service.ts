import { ComponentRef, DestroyRef, inject, Injectable, Injector } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { Observable, Subscription } from 'rxjs';
import { SharedRichPopupComponent } from './rich-popup.component';
import { SharedRichPopupContent } from './rich-popup.model';

/** a hover this long opens it */
const OPEN_DELAY_MS = 300;
/** leaving for this long closes it, so the pointer can cross from the word to the popup */
const CLOSE_DELAY_MS = 200;
const POPUP_ID = 'shared-rich-popup';

/**
 * One rich popup at a time, by its anchor (a link in text): opened after a hover, at once on focus or a tap; closed
 * when the pointer leaves both it and the anchor, on Escape, focus moving away, or a tap outside. While it's open
 * the anchor is described by it, so a screen reader reads the entry with the link
 */
@Injectable({ providedIn: 'root' })
export class SharedRichPopupService {
  private readonly overlay = inject(Overlay);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private overlayRef: OverlayRef | null = null;
  private anchor: HTMLElement | null = null;
  private loading: Subscription | null = null;
  private outside: Subscription | null = null;
  private openTimer: ReturnType<typeof setTimeout> | undefined;
  private closeTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && this.overlayRef) {
      event.preventDefault();
      this.close();
    }
  };

  constructor() {
    inject(DestroyRef).onDestroy(() => this.close());
  }

  /** after a hover: opens unless the pointer leaves first */
  openSoon(anchor: HTMLElement, load: () => Observable<SharedRichPopupContent>): void {
    clearTimeout(this.closeTimer);
    if (this.anchor === anchor && this.overlayRef) return;
    clearTimeout(this.openTimer);
    // eslint-disable-next-line no-restricted-globals -- the hover delay before opening; cleared on close
    this.openTimer = setTimeout(() => this.open(anchor, load), OPEN_DELAY_MS);
  }

  /** the pointer left the anchor or the popup */
  closeSoon(): void {
    clearTimeout(this.openTimer);
    clearTimeout(this.closeTimer);
    // eslint-disable-next-line no-restricted-globals -- time to cross from the link to the popup; cleared on open
    this.closeTimer = setTimeout(() => this.close(), CLOSE_DELAY_MS);
  }

  isOpenFor(anchor: HTMLElement): boolean {
    return this.anchor === anchor && !!this.overlayRef;
  }

  /** Closes it when it's for a link inside element: the page with the link is going (one about to open checks) */
  closeWithin(element: HTMLElement): void {
    if (this.anchor && element.contains(this.anchor)) this.close();
  }

  open(anchor: HTMLElement, load: () => Observable<SharedRichPopupContent>): void {
    clearTimeout(this.openTimer);
    clearTimeout(this.closeTimer);
    if (this.isOpenFor(anchor)) return;
    this.close();
    // the page moved on during the hover delay: the link is gone
    if (!anchor.isConnected) return;
    this.anchor = anchor;
    const link = anchor.getAttribute('href') ?? undefined;
    const position = this.overlay
      .position()
      .flexibleConnectedTo(anchor)
      .withPush(true)
      .withPositions([
        { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
        { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
      ]);
    this.overlayRef = this.overlay.create({
      positionStrategy: position,
      scrollStrategy: this.overlay.scrollStrategies.reposition(),
      maxWidth: 'calc(100vw - 2rem)',
      maxHeight: '60vh',
    });
    const popup: ComponentRef<SharedRichPopupComponent> = this.overlayRef.attach(
      new ComponentPortal(SharedRichPopupComponent, null, this.injector),
    );
    popup.setInput('state', { status: 'loading' });
    this.loading = load().subscribe({
      next: (content) => {
        popup.setInput('state', { status: 'ready', content });
        // taller now: it may need to flip above the word
        this.overlayRef?.updatePosition();
      },
      error: () => popup.setInput('state', { status: 'error', link }),
    });
    popup.instance.hovered.subscribe((inside) => (inside ? clearTimeout(this.closeTimer) : this.closeSoon()));
    popup.instance.followed.subscribe(() => this.close());
    this.outside = this.overlayRef.outsidePointerEvents().subscribe((event) => {
      if (!anchor.contains(event.target as Node)) this.close();
    });
    anchor.setAttribute('aria-describedby', POPUP_ID);
    // removed by hand: zone.js can't take a listener's abort signal
    this.document.addEventListener('keydown', this.onKey, true);
  }

  close(): void {
    clearTimeout(this.openTimer);
    clearTimeout(this.closeTimer);
    this.loading?.unsubscribe();
    this.outside?.unsubscribe();
    this.loading = this.outside = null;
    this.anchor?.removeAttribute('aria-describedby');
    this.anchor = null;
    this.overlayRef?.dispose();
    this.overlayRef = null;
    this.document.removeEventListener('keydown', this.onKey, true);
  }
}
