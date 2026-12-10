import { catalogRouteResources } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndMonsterApiService } from '../services/monsters-api.service';

/** Route `resources` for `monsters/:slug`: the shared catalog ones (`lookup`, `suggestions`) */
export const monsterRouteResources = catalogRouteResources(DndMonsterApiService);
