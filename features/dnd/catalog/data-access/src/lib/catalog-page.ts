import { computed, effect, inject, linkedSignal, Resource } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';

type CatalogVersion = DndCatalogModels.Catalog.CatalogVersion;

/** `value()` throws while a resource is in error, so read it through this */
const valueOf = <T>(resource: Resource<T | undefined>): T | undefined =>
  resource.hasValue() ? resource.value() : undefined;

/**
 * What a catalog view page shows from its route resources (`catalogRouteResources`). Call it in a
 * field initializer. Once the default version loads, its source goes into the URL (`?source=`) so a
 * reload or a copied link stays on it; replaceUrl leaves the Back button as it was.
 */
export const catalogPage = <T extends CatalogVersion>(
  lookup: () => Resource<DndCatalogModels.Catalog.CatalogLookup<T> | undefined>,
  suggestions: () => Resource<CatalogVersion[] | undefined>,
) => {
  const router = inject(Router);
  const route = inject(ActivatedRoute);
  const found = computed(() => valueOf(lookup()));
  // the last entry stays on screen while the next one loads, e.g. when switching versions
  const shown = linkedSignal<T | undefined, T | undefined>({
    source: () => found()?.entry,
    computation: (entry, previous) => entry ?? previous?.value,
  });
  const versions = linkedSignal<CatalogVersion[] | undefined, CatalogVersion[]>({
    source: () => found()?.versions,
    computation: (list, previous) => list ?? previous?.value ?? [],
  });
  effect(() => {
    const entry = lookup().status() === 'resolved' ? found()?.entry : undefined;
    if (!entry || route.snapshot.queryParamMap.has('source')) return;
    void router.navigate([], {
      relativeTo: route,
      queryParams: { source: entry.source.slug },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });
  return {
    shown,
    versions,
    notFound: computed(() => {
      const error = lookup().error();
      return error instanceof HttpErrorResponse && error.status === 404;
    }),
    errorMessage: computed(() => {
      const error = lookup().error();
      return error ? getErrorMessage(error) : null;
    }),
    suggestions: computed(() => valueOf(suggestions()) ?? []),
  };
};
