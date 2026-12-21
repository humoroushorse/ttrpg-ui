import { Observable, shareReplay, tap } from 'rxjs';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';
type Ref = DndCatalogModels.Refs.Ref;
type RefContent = DndCatalogModels.Refs.RefContent;
/** A long spell list has a few hundred references; past that the oldest go */
const CACHE_SIZE = 200;
/**
 * The loader with a cache: hovering a reference again shows it without a request, and a second hover while the
 * first is loading shares its request. A failed load isn't kept, so the next hover tries again
 */
export function cachedRefLoader(load: (ref: Ref) => Observable<RefContent>): (ref: Ref) => Observable<RefContent> {
  const cache = new Map<string, Observable<RefContent>>();
  return (ref) => {
    const key = `${ref.type}:${ref.slug}:${ref.version}`;
    const cached = cache.get(key);
    if (cached) {
      // a Map keeps insertion order, so moving it to the end keeps the oldest first
      cache.delete(key);
      cache.set(key, cached);
      return cached;
    }
    const loading = load(ref).pipe(
      tap({ error: () => cache.delete(key) }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    cache.set(key, loading);
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string);
    return loading;
  };
}
