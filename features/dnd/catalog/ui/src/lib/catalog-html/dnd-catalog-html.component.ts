import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { SharedRichPopupService } from '@ttrpg-ui/shared/rich-popup/ui';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';

const { refOf, refsToLinks, DND_REF_LOADER } = DndCatalogModels.Refs;

/**
 * Catalog text (a spell's, a condition's, a rule's), with its references as links to their pages. Hovering one, or
 * focusing it, shows its entry in a popup; on touch, a tap shows it, the popup's Open going to the page. Without a
 * loader (DND_REF_LOADER) they're links only
 */
@Component({
  selector: 'lib-dnd-catalog-html',
  template: `<div class="g-prose" [class]="textClass()" [innerHTML]="linked()"></div>`,
  styleUrl: './dnd-catalog-html.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(click)': 'onClick($event)',
    '(pointerdown)': 'onPress($event)',
    '(mouseover)': 'onOver($event)',
    '(mouseout)': 'onOut($event)',
    '(focusin)': 'onFocus($event)',
    '(focusout)': 'onBlur($event)',
  },
})
export class DndCatalogHtmlComponent {
  readonly html = input.required<string>();
  /** the text's type class: g-text-body (default), g-text-body-sm */
  readonly textClass = input('g-text-body');

  private readonly router = inject(Router);
  private readonly popups = inject(SharedRichPopupService);
  private readonly load = inject(DND_REF_LOADER, { optional: true });
  protected touch = false;
  /** Android focuses a tapped link before its click, which opens the popup; the tap still only shows it */
  private openAtPress = false;
  protected readonly linked = computed(() => refsToLinks(this.html()));

  constructor() {
    // the service is the app's: a popup for one of these links doesn't outlive them
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    inject(DestroyRef).onDestroy(() => this.popups.closeWithin(host));
  }

  private refAnchor(event: Event): HTMLAnchorElement | null {
    const anchor = (event.target as HTMLElement | null)?.closest('a.g-ref');
    return anchor instanceof HTMLAnchorElement ? anchor : null;
  }

  private show(anchor: HTMLAnchorElement, soon: boolean): void {
    const ref = refOf(anchor.getAttribute('href'));
    const load = this.load;
    if (!ref || !load) return;
    if (soon) this.popups.openSoon(anchor, () => load(ref));
    else this.popups.open(anchor, () => load(ref));
  }

  protected onPress(event: PointerEvent): void {
    this.touch = event.pointerType === 'touch';
    const anchor = this.refAnchor(event);
    this.openAtPress = !!anchor && this.popups.isOpenFor(anchor);
  }
  protected onClick(event: MouseEvent): void {
    const anchor = this.refAnchor(event);
    if (!anchor || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    // a tap shows the entry first; its Open goes to the page
    if (this.touch && this.load && !this.openAtPress) {
      this.show(anchor, false);
      return;
    }
    this.popups.close();
    this.router.navigateByUrl(anchor.getAttribute('href') ?? '/');
  }

  protected onOver(event: MouseEvent): void {
    const anchor = this.refAnchor(event);
    if (anchor && !this.touch) this.show(anchor, true);
  }

  protected onOut(event: MouseEvent): void {
    if (this.refAnchor(event) && !this.touch) this.popups.closeSoon();
  }

  protected onFocus(event: FocusEvent): void {
    const anchor = this.refAnchor(event);
    if (anchor) this.show(anchor, false);
  }

  protected onBlur(event: FocusEvent): void {
    if (this.refAnchor(event)) this.popups.closeSoon();
  }
}
