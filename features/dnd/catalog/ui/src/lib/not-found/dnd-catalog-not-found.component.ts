import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TitleCasePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';

/** A catalog page that couldn't show its entry: why, and links to what it might have meant */
@Component({
  selector: 'lib-dnd-catalog-not-found',
  imports: [RouterLink, TitleCasePipe, MatCardModule],
  templateUrl: './dnd-catalog-not-found.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCatalogNotFoundComponent {
  /** The URL segment after /dnd: spells */
  readonly path = input.required<string>();
  /** As the screen says it: spell, glossary entry */
  readonly entityName = input.required<string>();
  /** A 404, rather than the API failing */
  readonly notFound = input.required<boolean>();
  /** The API's reason: No spell called "fire-ball". */
  readonly message = input.required<string | null>();
  readonly suggestions = input.required<DndCatalogModels.Catalog.CatalogVersion[]>();

  protected readonly options = computed(() =>
    this.suggestions().map((version) => ({
      id: version.id,
      label: `${version.name} · ${DndCatalogModels.Catalog.versionLabel(version)}`,
      link: DndCatalogModels.Catalog.catalogLink(this.path(), version),
    })),
  );
}
