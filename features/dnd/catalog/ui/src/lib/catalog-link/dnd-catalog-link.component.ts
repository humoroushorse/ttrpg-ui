import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';

/**
 * A catalog entry's name as a link to its page, opening in a new tab so the page it's on (the table) stays open:
 * a spell from the Spells tab, a monster a summon allows, a ref in a description later
 */
@Component({
  selector: 'lib-dnd-catalog-link',
  imports: [MatIconModule, RouterLink],
  template: `<a
    class="dnd-catalog-link"
    target="_blank"
    rel="noopener"
    [routerLink]="link().commands"
    [queryParams]="link().queryParams"
    >{{ text() }}<mat-icon inline aria-hidden="true">open_in_new</mat-icon
    ><span class="sr-only"> (opens in a new tab)</span></a
  >`,
  styleUrl: './dnd-catalog-link.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCatalogLinkComponent {
  /** the catalog's path: spells, monsters, classes, ... */
  readonly path = input.required<string>();
  readonly slug = input.required<string>();
  /** the source's slug (phb_2024), which picks the version */
  readonly source = input.required<string>();
  readonly text = input.required<string>();
  protected readonly link = computed(() =>
    DndCatalogModels.Catalog.catalogLink(this.path(), { slug: this.slug(), source: { slug: this.source() } }),
  );
}
