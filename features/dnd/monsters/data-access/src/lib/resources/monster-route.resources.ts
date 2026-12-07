import { inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { nonBlocking, ResourceContext } from '@angular/router';
import { DndMonsterApiService } from '../services/monsters-api.service';

/**
 * Route `resources` for `monsters/:source/:slug`, bound to the page's input of the same name.
 * Non-blocking: the page shows right away and renders the resource's loading and error states.
 */
export const monsterRouteResources = (ctx: ResourceContext) => {
  const api = inject(DndMonsterApiService);
  const monster = rxResource({
    params: () => {
      const { source, slug } = ctx.params();
      return source && slug ? { source: source as string, slug: slug as string } : undefined;
    },
    stream: ({ params }) => api.getBySlugs(params.source, params.slug),
  });
  return { monster: nonBlocking(monster) };
};
