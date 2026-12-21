import { EntityId, SelectEntityId } from '@ngrx/signals/entities';
import { SharedModels } from '@ttrpg-ui/shared/models';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';

/** The source an entry is printed in, as entries carry it */
export interface SourceRef {
  id: string;
  /** phb_2024; the entry URL's ?source= */
  slug: string;
  name: string;
  /** PHB */
  name_short: string;
}

/** A condition as the API returns it (go_dnd `api/openapi/dnd.yaml`, `Condition`). Add the condition's own fields below the shared ones. */
export interface ConditionSchema {
  id: string;
  source_id: string;
  source: SourceRef;
  /** unique within its source; the last part of the entry's URL */
  slug: string;
  name: string;
  /** "2024" */
  dnd_version: string;
  dnd_version_year: number;
  is_unearthed_arcana: boolean;
  is_homebrew: boolean;
  /** e.g. third_party */
  marks: string[];
  /** HTML */
  description: string;
  /** Exhaustion's: what each level does */
  levels: ConditionLevel[];
  created_at: string;
  created_by: string | null;
  updated_at: string;
  updated_by: string | null;
}

/** One level of a condition that has them (Exhaustion) */
export interface ConditionLevel {
  level: number;
  effect: string;
}

export const selectConditionId: SelectEntityId<ConditionSchema> = (condition) => condition.id;

export const selectConditionIdKey: EntityId = 'id' as keyof ConditionSchema;

/** The condition page's URL, to this version: /dnd/conditions/:slug?source=:source */
export const conditionRoute = (condition: Pick<ConditionSchema, 'slug' | 'source'>): SharedModels.Route.Link =>
  DndCatalogModels.Catalog.catalogLink('conditions', condition);
