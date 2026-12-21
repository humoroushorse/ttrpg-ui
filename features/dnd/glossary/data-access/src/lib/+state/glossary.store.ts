import { inject } from '@angular/core';
import { signalStore, type, withFeature, withState } from '@ngrx/signals';
import { withEntities } from '@ngrx/signals/entities';
import { SharedModels } from '@ttrpg-ui/shared/models';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { SharedTableService } from '@ttrpg-ui/shared/table/data-access';
import { withFilters, withPagination, withServerList, withSort } from '@ttrpg-ui/shared/store/util';

import { DndGlossaryModels } from '@ttrpg-ui/features/dnd/glossary/models';
import { DndGlossaryApiService } from '../services/glossary-api.service';

type StoreSchema = DndGlossaryModels.Glossary.GlossarySchema;

/** The glossary list: one server page at a time, with the shared table's sort and filters. Read only. */
export const DndGlossaryStore = signalStore(
  { providedIn: 'root' },
  // the base state also defines entityMap/ids, so withEntities comes after it
  withState<SharedModels.Store.BaseState<StoreSchema>>(SharedModels.Store.getBaseStateDefault<StoreSchema>()),
  withEntities({ entity: type<StoreSchema>() }),
  withState({
    entitySelectId: DndGlossaryModels.Glossary.selectGlossaryId,
    entityIdKey: DndGlossaryModels.Glossary.selectGlossaryIdKey,
    entityNameSingle: 'glossary',
    entityNamePlural: 'glossary',
  }),
  SharedModels.Store.withComputedBase<StoreSchema>(),
  withPagination({ pageSize: () => inject(SharedTableService).selectedPageSize() }),
  withSort(),
  withFilters(),
  withFeature((_store, api = inject(DndGlossaryApiService), notifications = inject(SharedNotificationService)) =>
    withServerList<StoreSchema>({
      load: (query) => api.getList(query),
      errorSummary: 'Error fetching glossary',
      onError: (summary) => notifications.openSnackBar(summary, 'close'),
    }),
  ),
);
