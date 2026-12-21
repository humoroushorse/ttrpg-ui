import { catalogRouteResources } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndGlossaryApiService } from '../services/glossary-api.service';

/** Route `resources` for `glossary/:slug`: the shared catalog ones (`lookup`, `suggestions`) */
export const glossaryRouteResources = catalogRouteResources(DndGlossaryApiService);
