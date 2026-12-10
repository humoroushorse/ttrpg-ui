import { HttpClient, HttpParams } from '@angular/common/http';
import { map, Observable } from 'rxjs';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';

type CatalogVersion = DndCatalogModels.Catalog.CatalogVersion;

/** What a catalog entity's API service gives the shared route resources */
export interface CatalogApi<T> {
  getVersions(request: DndCatalogModels.Catalog.VersionRequest): Observable<DndCatalogModels.Catalog.CatalogLookup<T>>;
  findByName(slug: string): Observable<CatalogVersion[]>;
}

/** "did you mean" lists at most this many */
const SUGGESTIONS = 10;

/** `GET <url>/versions/{slug}?source=&edition=` (url is the entity's: .../classes) */
export const getCatalogVersions = <T>(
  http: HttpClient,
  url: string,
  request: DndCatalogModels.Catalog.VersionRequest,
): Observable<DndCatalogModels.Catalog.CatalogLookup<T>> => {
  let params = new HttpParams();
  if (request.source) params = params.set('source', request.source);
  if (request.edition) params = params.set('edition', request.edition);
  return http.get<DndCatalogModels.Catalog.CatalogLookup<T>>(`${url}/versions/${encodeURIComponent(request.slug)}`, {
    params,
  });
};

/**
 * Entries named like the slug: its words together ("fire ball") or any word of three letters or
 * more. One per entry: the list's first, which is by name, then newest edition.
 */
export const findCatalogByName = (http: HttpClient, url: string, slug: string): Observable<CatalogVersion[]> => {
  const words = DndCatalogModels.Catalog.slugWords(slug);
  const names = [...new Set([words.join(' '), ...words.filter((word) => word.length >= 3)])];
  const params = new HttpParams()
    .set('name', names.join(','))
    .set('fields', 'slug,name,dnd_version_year,is_unearthed_arcana,is_homebrew,source,version_key')
    .set('limit', SUGGESTIONS * 5);
  return http.get<{ entities?: (CatalogVersion & { version_key: string })[] }>(`${url}/query`, { params }).pipe(
    map((res) => {
      const seen = new Set<string>();
      const firstOfEach = (res.entities ?? []).filter((entry) => {
        if (seen.has(entry.version_key)) return false;
        seen.add(entry.version_key);
        return true;
      });
      return firstOfEach.slice(0, SUGGESTIONS);
    }),
  );
};
