import { inject, Injector } from '@angular/core';
import { from, Observable, switchMap } from 'rxjs';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';
import { cachedRefLoader } from '@ttrpg-ui/features/dnd/catalog/data-access';
type Ref = DndCatalogModels.Refs.Ref;
type RefContent = DndCatalogModels.Refs.RefContent;
/**
 * DND_REF_LOADER. It lives in the app because it reads every catalog type's API, which build on the catalog's own
 * libraries. The wording code loads with the first popup, so it stays out of the start-up bundle
 */
export function dndRefLoader(): (ref: Ref) => Observable<RefContent> {
  const injector = inject(Injector);
  return cachedRefLoader((ref) =>
    from(import('./dnd-ref-content')).pipe(switchMap(({ refContent }) => refContent(injector, ref))),
  );
}
