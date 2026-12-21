import { catalogRouteResources } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndConditionApiService } from '../services/conditions-api.service';

/** Route `resources` for `conditions/:slug`: the shared catalog ones (`lookup`, `suggestions`) */
export const conditionRouteResources = catalogRouteResources(DndConditionApiService);
