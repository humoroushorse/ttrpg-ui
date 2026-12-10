import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';

type CatalogVersion = DndCatalogModels.Catalog.CatalogVersion;

/** A menu of links to an entry's other versions (sources, editions); nothing when it has one */
@Component({
  selector: 'lib-dnd-catalog-versions',
  imports: [RouterLink, MatButtonModule, MatIconModule, MatMenuModule],
  templateUrl: './dnd-catalog-versions.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCatalogVersionsComponent {
  /** The URL segment after /dnd: spells */
  readonly path = input.required<string>();
  /** In the order the API gives them: official first, then newest */
  readonly versions = input.required<CatalogVersion[]>();
  /** The entry on the page */
  readonly current = input.required<DndCatalogModels.Catalog.VersionOf>();

  protected readonly currentLabel = computed(() => DndCatalogModels.Catalog.versionLabel(this.current()));

  protected readonly options = computed(() => {
    const current = this.current();
    return this.versions().map((version) => {
      const label = DndCatalogModels.Catalog.versionLabel(version);
      return {
        id: version.id,
        // a renamed reprint (Way of the Four Elements) says its own name
        label: version.name === current.name ? label : `${version.name} · ${label}`,
        link: DndCatalogModels.Catalog.catalogLink(this.path(), version),
        current: version.id === current.id,
      };
    });
  });
}
