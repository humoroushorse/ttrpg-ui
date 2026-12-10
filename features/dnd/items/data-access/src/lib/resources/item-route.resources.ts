import { catalogRouteResources } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndItemApiService } from '../services/items-api.service';

/** Route `resources` for `items/:slug`: the shared catalog ones (`lookup`, `suggestions`) */
export const itemRouteResources = catalogRouteResources(DndItemApiService);
