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

/** A glossary as the API returns it (go_dnd `api/openapi/dnd.yaml`, `Glossary`). Add the glossary's own fields below the shared ones. */
export interface GlossarySchema {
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
  category: GlossaryCategory;
  /** a table by level some entries have (Breaking Objects: each AC, as level, and its substances, as effect) */
  levels: { level: number; effect: string }[];
  created_at: string;
  created_by: string | null;
  updated_at: string;
  updated_by: string | null;
}

/** The rules glossary's categories (2024) */
export type GlossaryCategory = 'action' | 'area_of_effect' | 'attitude' | 'general' | 'hazard';
export const GLOSSARY_CATEGORIES: readonly GlossaryCategory[] = [
  'action',
  'area_of_effect',
  'attitude',
  'general',
  'hazard',
];

export const selectGlossaryId: SelectEntityId<GlossarySchema> = (glossary) => glossary.id;

export const selectGlossaryIdKey: EntityId = 'id' as keyof GlossarySchema;

/** The glossary page's URL, to this version: /dnd/glossary/:slug?source=:source */
export const glossaryRoute = (glossary: Pick<GlossarySchema, 'slug' | 'source'>): SharedModels.Route.Link =>
  DndCatalogModels.Catalog.catalogLink('glossary', glossary);
