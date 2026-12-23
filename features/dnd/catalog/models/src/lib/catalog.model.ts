import { SharedModels } from '@ttrpg-ui/shared/models';

/** The source an entry is printed in, as entries carry it */
export interface SourceRef {
  id: string;
  /** phb_2024 */
  slug: string;
  name: string;
  /** PHB */
  name_short: string;
}

/** One version of a catalog entry (go_dnd `CatalogVersion`): the same entry in another source or edition */
export interface CatalogVersion {
  id: string;
  slug: string;
  name: string;
  dnd_version_year: number;
  is_unearthed_arcana: boolean;
  is_homebrew: boolean;
  source: SourceRef;
}

/** `GET /<entity>/versions/{slug}`: the version to show and every version of it, official first, then newest */
export interface CatalogLookup<T> {
  entry: T;
  versions: CatalogVersion[];
}

/** What a catalog page asks for: the URL's slug, and `?source=` (a source slug) or `?edition=` (a year) */
export interface VersionRequest {
  slug: string;
  source?: string;
  edition?: string;
}

/**
 * Filling the shown version's source into the URL (`fireball` to `fireball?source=phb_2024`) asks
 * for the same version, so it isn't a new request.
 */
export const sameRequest = (
  before: VersionRequest | undefined,
  after: VersionRequest | undefined,
  shownSource: string | undefined,
): boolean =>
  before?.slug === after?.slug &&
  before?.edition === after?.edition &&
  (before?.source === after?.source || (before?.source === undefined && after?.source === shownSource));

/** A catalog page's link, to that exact version: /dnd/<path>/<slug>?source=<source slug> */
export const catalogLink = (
  path: string,
  entry: Pick<CatalogVersion, 'slug'> & { source: Pick<SourceRef, 'slug'> },
): SharedModels.Route.Link => ({
  commands: ['/', 'dnd', path, entry.slug],
  queryParams: { source: entry.source.slug },
});

/** A list row's link name: entries in several sources share a name, so it says which (Fighter, PHB (2024)) */
export const catalogLinkLabel = (
  entry: Pick<CatalogVersion, 'name' | 'dnd_version_year'> & { source: Pick<SourceRef, 'name_short'> },
): string => `${entry.name}, ${entry.source.name_short} (${entry.dnd_version_year})`;
/** The version an entry is: any entry has these (a spell's flags may be left out) */
export type VersionOf = Pick<CatalogVersion, 'id' | 'name' | 'dnd_version_year'> &
  Partial<Pick<CatalogVersion, 'is_unearthed_arcana' | 'is_homebrew'>> & {
    source: Pick<SourceRef, 'slug' | 'name_short'>;
  };

/** "PHB (2024)", "UA-69 (2014) · Unearthed Arcana" */
export const versionLabel = (version: Omit<VersionOf, 'id' | 'name'>): string =>
  [
    `${version.source.name_short} (${version.dnd_version_year})`,
    version.is_unearthed_arcana && 'Unearthed Arcana',
    version.is_homebrew && 'Homebrew',
  ]
    .filter(Boolean)
    .join(' · ');

/** "did you mean" searches by the slug's words: monk_four-elements becomes "monk four elements" */
export const slugWords = (slug: string): string[] => slug.split(/[-_]+/).filter((word) => word.length > 0);
