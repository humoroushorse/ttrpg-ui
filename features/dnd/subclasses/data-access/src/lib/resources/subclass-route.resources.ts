import { catalogRouteResources } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndSubclassApiService } from '../services/subclasses-api.service';

/** Route `resources` for `subclasses/:slug`: the shared catalog ones (`lookup`, `suggestions`) */
export const subclassRouteResources = catalogRouteResources(DndSubclassApiService);
