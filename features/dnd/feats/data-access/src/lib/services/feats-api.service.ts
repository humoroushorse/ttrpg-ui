import { computed, inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { map, Observable } from 'rxjs';
import { SharedModels } from '@ttrpg-ui/shared/models';
import { DndFeatModels } from '@ttrpg-ui/features/dnd/feats/models';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';
import { CatalogApi, findCatalogByName, getCatalogVersions } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';

type Feat = DndFeatModels.Feats.FeatSchema;

interface FeatQueryResponse {
  entities?: Feat[];
  total_entities_count?: number;
}

/**
 * The fields the list page's columns use (id always comes back). Without `?fields=` the list
 * would carry every entry's big JSON columns.
 */
const LIST_FIELDS: (keyof Feat)[] = [
  'source',
  'slug',
  'name',
  'dnd_version_year',
  'is_unearthed_arcana',
  'is_homebrew',
  'category',
  'prerequisites',
];

@Injectable({ providedIn: 'root' })
export class DndFeatApiService implements CatalogApi<Feat> {
  private readonly config = inject(DND_API_CONFIG);

  private readonly http = inject(HttpClient);

  // a signal: app.config.json can load after this service is created
  private readonly url = computed(() => `${this.config.appConfig().APP_TTRPG_DND__API_BASE_PATH}/feats`);

  /** One page. Sort and filters go as JSON (AG Grid-shaped models), as the shared table emits them */
  getList(query: SharedModels.Store.ListQuery): Observable<SharedModels.Store.ListResponse<Feat>> {
    let params = new HttpParams().set('limit', query.limit).set('offset', query.offset);
    if (query.sort) params = params.set('sort', JSON.stringify([query.sort]));
    if (Object.keys(query.filters).length) params = params.set('filter', JSON.stringify(query.filters));
    params = params.set('fields', LIST_FIELDS.join(','));
    return this.http
      .get<FeatQueryResponse>(`${this.url()}/query`, { params })
      .pipe(map((r) => ({ entities: r.entities ?? [], total: r.total_entities_count ?? r.entities?.length ?? 0 })));
  }

  getById(id: string): Observable<Feat> {
    return this.http.get<Feat>(`${this.url()}/${encodeURIComponent(id)}`);
  }

  /** The version to show (`?source=`, `?edition=`, else official, then newest) and every version of it */
  getVersions(
    request: DndCatalogModels.Catalog.VersionRequest,
  ): Observable<DndCatalogModels.Catalog.CatalogLookup<Feat>> {
    return getCatalogVersions<Feat>(this.http, this.url(), request);
  }

  /** Entries named like the slug, for "did you mean" */
  findByName(slug: string): Observable<DndCatalogModels.Catalog.CatalogVersion[]> {
    return findCatalogByName(this.http, this.url(), slug);
  }
}
