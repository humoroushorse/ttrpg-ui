import { Injector } from '@angular/core';
import { map, Observable } from 'rxjs';
import { SharedModels } from '@ttrpg-ui/shared/models';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';
import { DndSpellApiService } from '@ttrpg-ui/features/dnd/spells/data-access';

type Pick = DndCatalogModels.SpellSearch.SpellPick;

interface Atom {
  type?: string;
  kind?: string;
  choice?: unknown;
}

/** The first page of catalog spells named like search, as the add-effect dialog's picker shows them */
export function spellPicks(injector: Injector, search: string): Observable<Pick[]> {
  const filters = { name: { filterType: 'text', type: 'contains', filter: search } };
  return injector
    .get(DndSpellApiService)
    .getList({ limit: 10, offset: 0, sort: null, filters } as SharedModels.Store.ListQuery)
    .pipe(
      map((page) =>
        page.entities.map((spell) => {
          const atoms = ((spell as { effects?: Atom[] }).effects ?? []).filter((a) => a.type === 'roll_bonus');
          return {
            id: spell.id,
            name: spell.name,
            source: `${spell.source?.name_short ?? ''} ${spell.dnd_version_year ?? ''}`.trim(),
            asksSkill: atoms.some((a) => a.kind === 'skill' && !!a.choice),
            changesRolls: atoms.length > 0,
            concentration: !!spell.is_concentration,
          };
        }),
      ),
    );
}
