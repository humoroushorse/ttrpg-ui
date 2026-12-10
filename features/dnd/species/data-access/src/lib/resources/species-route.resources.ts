import { catalogRouteResources } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndSpeciesApiService } from '../services/species-api.service';

/** Route `resources` for `species/:slug`: the shared catalog ones (`lookup`, `suggestions`) */
export const speciesRouteResources = catalogRouteResources(DndSpeciesApiService);
