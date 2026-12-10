import { catalogRouteResources } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndSpellApiService } from '../services/dnd-spells-api.service';

/** Route `resources` for `spells/:slug`: the shared catalog ones (`lookup`, `suggestions`) */
export const spellRouteResources = catalogRouteResources(DndSpellApiService);
