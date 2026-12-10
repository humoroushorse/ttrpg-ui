import { inject } from '@angular/core';
import { signalStore, type, withFeature, withState } from '@ngrx/signals';
import { withEntities } from '@ngrx/signals/entities';
import { SharedModels } from '@ttrpg-ui/shared/models';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { SharedTableService } from '@ttrpg-ui/shared/table/data-access';
import { withFilters, withPagination, withServerList, withSort } from '@ttrpg-ui/shared/store/util';

import { DndMonsterModels } from '@ttrpg-ui/features/dnd/monsters/models';
import { DndMonsterApiService } from '../services/monsters-api.service';

type StoreSchema = DndMonsterModels.Monsters.MonsterSchema;

/** The monsters list: one server page at a time, with the shared table's sort and filters. Read only. */
export const DndMonstersStore = signalStore(
  { providedIn: 'root' },
  // entityMap and ids come from withEntities alone: defined twice, NgRx warns that they're overridden
  withState<SharedModels.Store.BaseStateWithoutEntities>(SharedModels.Store.getBaseStateWithoutEntitiesDefault()),
  withEntities({ entity: type<StoreSchema>() }),
  withState({
    entitySelectId: DndMonsterModels.Monsters.selectMonsterId,
    entityIdKey: DndMonsterModels.Monsters.selectMonsterIdKey,
    entityNameSingle: 'monster',
    entityNamePlural: 'monsters',
  }),
  SharedModels.Store.withComputedBase<StoreSchema>(),
  withPagination({ pageSize: () => inject(SharedTableService).selectedPageSize() }),
  withSort(),
  withFilters(),
  withFeature((_store, api = inject(DndMonsterApiService), notifications = inject(SharedNotificationService)) =>
    withServerList<StoreSchema>({
      load: (query) => api.getList(query),
      errorSummary: 'Error fetching monsters',
      onError: (summary) => notifications.openSnackBar(summary, 'close'),
    }),
  ),
);
