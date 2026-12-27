import { inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { nonBlocking, ResourceContext } from '@angular/router';
import { DndCharacterApiService } from '../services/characters-api.service';
import { DndOfflineCopies } from '../offline/offline-copies.service';

/** `?level=` as a planned level to preview, or undefined for the current level */
const levelParam = (value: unknown): number | undefined => {
  const level = Number(value);
  return Number.isInteger(level) && level >= 1 && level <= 20 ? level : undefined;
};

/**
 * Route `resources` for `characters/:id`, bound to the page's inputs of the same names: the
 * character's build and its computed sheet. `?level=` computes the sheet at another planned level.
 * Non-blocking: the page shows right away and renders each resource's loading and error states. Offline, the build
 * and the current level's sheet come from the copy kept on the device (DndOfflineCopies).
 */
export const characterRouteResources = (ctx: ResourceContext) => {
  const api = inject(DndCharacterApiService);
  const copies = inject(DndOfflineCopies);
  const id = () => (ctx.params()['id'] as string | undefined) || undefined;
  const character = rxResource({
    params: () => {
      const characterId = id();
      return characterId ? { id: characterId, revision: copies.revision() } : undefined;
    },
    stream: ({ params }) => copies.withCopy(params.id, 'character', api.getById(params.id)),
  });
  const sheet = rxResource({
    params: () => {
      const characterId = id();
      const level = levelParam(ctx.queryParams()['level']);
      return characterId ? { id: characterId, level, revision: copies.revision() } : undefined;
    },
    // only the current level's is kept
    stream: ({ params }) =>
      params.level === undefined
        ? copies.withCopy(params.id, 'sheet', api.getSheet(params.id))
        : api.getSheet(params.id, params.level),
  });
  return { character: nonBlocking(character), sheet: nonBlocking(sheet) };
};
