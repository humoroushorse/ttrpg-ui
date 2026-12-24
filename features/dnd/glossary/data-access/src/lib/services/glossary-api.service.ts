import { computed, inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { map, Observable } from 'rxjs';
import { SharedModels } from '@ttrpg-ui/shared/models';
import { DndGlossaryModels } from '@ttrpg-ui/features/dnd/glossary/models';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';
import { CatalogApi, findCatalogByName, getCatalogVersions } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';

type Glossary = DndGlossaryModels.Glossary.GlossarySchema;

interface GlossaryQueryResponse {
  entities?: Glossary[];
  total_entities_count?: number;
}

/**
 * The fields the list page's columns use (id always comes back). Without `?fields=` the list
 * would carry every entry's big JSON columns.
 */
const LIST_FIELDS: (keyof Glossary)[] = [
  'source',
  'slug',
  'name',
  'category',
  'dnd_version_year',
  'is_unearthed_arcana',
  'is_homebrew',
];

@Injectable({ providedIn: 'root' })
export class DndGlossaryApiService implements CatalogApi<Glossary> {
  private readonly config = inject(DND_API_CONFIG);

  private readonly http = inject(HttpClient);

  // a signal: app.config.json can load after this service is created
  private readonly url = computed(() => `${this.config.appConfig().APP_TTRPG_DND__API_BASE_PATH}/glossary`);

  /** One page. Sort and filters go as JSON (AG Grid-shaped models), as the shared table emits them */
  getList(query: SharedModels.Store.ListQuery): Observable<SharedModels.Store.ListResponse<Glossary>> {
    let params = new HttpParams().set('limit', query.limit).set('offset', query.offset);
    if (query.sort) params = params.set('sort', JSON.stringify([query.sort]));
    if (Object.keys(query.filters).length) params = params.set('filter', JSON.stringify(query.filters));
    params = params.set('fields', LIST_FIELDS.join(','));
    return this.http
      .get<GlossaryQueryResponse>(`${this.url()}/query`, { params })
      .pipe(map((r) => ({ entities: r.entities ?? [], total: r.total_entities_count ?? r.entities?.length ?? 0 })));
  }

  /**
   * Every entry with its text, for the reading view (a few hundred at most), by name. The table pages through
   * them with getList
   */
  getAll(): Observable<Glossary[]> {
    const fields = [...LIST_FIELDS, 'description', 'levels'].join(',');
    const params = new HttpParams().set('limit', 1000).set('offset', 0).set('fields', fields);
    return this.http
      .get<GlossaryQueryResponse>(`${this.url()}/query`, { params })
      .pipe(map((r) => (r.entities ?? []).sort((a, b) => a.name.localeCompare(b.name))));
  }

  getById(id: string): Observable<Glossary> {
    return this.http.get<Glossary>(`${this.url()}/${encodeURIComponent(id)}`);
  }

  /** The version to show (`?source=`, `?edition=`, else official, then newest) and every version of it */
  getVersions(
    request: DndCatalogModels.Catalog.VersionRequest,
  ): Observable<DndCatalogModels.Catalog.CatalogLookup<Glossary>> {
    return getCatalogVersions<Glossary>(this.http, this.url(), request);
  }

  /** Entries named like the slug, for "did you mean" */
  findByName(slug: string): Observable<DndCatalogModels.Catalog.CatalogVersion[]> {
    return findCatalogByName(this.http, this.url(), slug);
  }
}
