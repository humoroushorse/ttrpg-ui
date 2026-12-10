import { catalogRouteResources } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndFeatApiService } from '../services/feats-api.service';

/** Route `resources` for `feats/:slug`: the shared catalog ones (`lookup`, `suggestions`) */
export const featRouteResources = catalogRouteResources(DndFeatApiService);
