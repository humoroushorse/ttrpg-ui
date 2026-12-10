import { catalogRouteResources } from '@ttrpg-ui/features/dnd/catalog/data-access';
import { DndClassApiService } from '../services/classes-api.service';

/** Route `resources` for `classes/:slug`: the shared catalog ones (`lookup`, `suggestions`) */
export const classRouteResources = catalogRouteResources(DndClassApiService);
