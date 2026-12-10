import { computed, inject, ProviderToken, Type } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { rxResource } from '@angular/core/rxjs-interop';
import { nonBlocking, ResourceContext, Route, Router } from '@angular/router';
import { catchError, map, tap } from 'rxjs';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';
import { CatalogApi } from './catalog-api';

type VersionRequest = DndCatalogModels.Catalog.VersionRequest;

/**
 * Route `resources` for a catalog view page, bound to its inputs of the same names:
 *
 * - `lookup`: `GET /versions/{slug}` for the URL's slug, `?source=` and `?edition=` (or `?year=`)
 * - `suggestions`: after a 404, the entry's versions (when `?source=` / `?edition=` matched none),
 *   or entries named like the slug
 *
 * Non-blocking: the page shows right away and renders their loading and error states.
 */
export const catalogRouteResources =
  <T extends DndCatalogModels.Catalog.CatalogVersion>(api: ProviderToken<CatalogApi<T>>) =>
  (ctx: ResourceContext) => {
    const service = inject(api);
    let shownSource: string | undefined;
    const request = computed(
      (): VersionRequest | undefined => {
        // an edit page's URL has the source in its path
        const { slug, source } = ctx.params() as { slug?: string; source?: string };
        // ?year= is what people type for ?edition=
        const query = ctx.queryParams() as { source?: string; edition?: string; year?: string };
        if (!slug) return undefined;
        const edition = query.edition || query.year || undefined;
        return { slug, source: query.source || source || undefined, edition };
      },
      { equal: (before, after) => DndCatalogModels.Catalog.sameRequest(before, after, shownSource) },
    );
    const lookup = rxResource({
      params: () => request(),
      stream: ({ params }) => service.getVersions(params).pipe(tap((found) => (shownSource = found.entry.source.slug))),
    });
    const suggestions = rxResource({
      params: () => {
        const error = lookup.error();
        return error instanceof HttpErrorResponse && error.status === 404 ? request() : undefined;
      },
      stream: ({ params }) => {
        const byName = service.findByName(params.slug);
        if (!params.source && !params.edition) return byName;
        // the entry exists, only not in that source or edition; without it, look by name
        return service.getVersions({ slug: params.slug }).pipe(
          map((found) => found.versions),
          catchError(() => byName),
        );
      },
    });
    return { lookup: nonBlocking(lookup), suggestions: nonBlocking(suggestions) };
  };

/**
 * A catalog entity's view routes: `<prefix>:slug` (with `?source=` / `?edition=`), and the old
 * `<prefix>:source/:slug` URLs redirected to it so saved links keep working. `path` is the URL
 * segment after /dnd (spells); `prefix` is for a feature-shell mounted above it (spells' is `spells/`).
 */
export const catalogViewRoutes = (
  path: string,
  component: Type<unknown>,
  resources: NonNullable<Route['resources']>,
  prefix = '',
): Route[] => [
  { path: `${prefix}:slug`, component, resources },
  {
    path: `${prefix}:source/:slug`,
    // full: `:source/:slug/edit` is an edit page, not an old view URL
    pathMatch: 'full',
    redirectTo: ({ params }) =>
      inject(Router).createUrlTree(['/', 'dnd', path, params['slug']], { queryParams: { source: params['source'] } }),
  },
];
