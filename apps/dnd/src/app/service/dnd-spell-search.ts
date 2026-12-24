import { inject, Injector } from '@angular/core';
import { from, Observable, of, switchMap } from 'rxjs';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';

/**
 * DND_SPELL_SEARCH: catalog spells named like it, for the add-effect dialog. The spells API loads with the first
 * search, so it stays out of the start-up bundle
 */
export function dndSpellSearch(): (name: string) => Observable<DndCatalogModels.SpellSearch.SpellPick[]> {
  const injector = inject(Injector);
  return (name) => {
    const search = name.trim();
    if (search.length < 2) return of([]);
    return from(import('./dnd-spell-search-content')).pipe(switchMap(({ spellPicks }) => spellPicks(injector, search)));
  };
}
