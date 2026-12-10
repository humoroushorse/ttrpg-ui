import { catalogRouteResources } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndBackgroundApiService } from '../services/backgrounds-api.service';

/** Route `resources` for `backgrounds/:slug`: the shared catalog ones (`lookup`, `suggestions`) */
export const backgroundRouteResources = catalogRouteResources(DndBackgroundApiService);
