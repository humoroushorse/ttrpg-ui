import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';

/**
 * A reference in catalog text (the ETL's `<ref type="glossary" slug="sphere" version="2024">Sphere</ref>`), shown as
 * a link to the entry's page, with its popup
 */
export type RefType = 'glossary' | 'condition' | 'spell';

export interface Ref {
  type: RefType;
  slug: string;
  /** the edition year */
  version: number;
}

/** Each type's pages, under /dnd */
const PATHS: Record<RefType, string> = { glossary: 'glossary', condition: 'conditions', spell: 'spells' };
const TYPES = Object.fromEntries(Object.entries(PATHS).map(([type, path]) => [path, type])) as Record<string, RefType>;

/** The entry's page: /dnd/glossary/sphere?edition=2024 */
export function refLink(ref: Ref): string {
  return `/dnd/${PATHS[ref.type]}/${encodeURIComponent(ref.slug)}?edition=${ref.version}`;
}

/** The reference a link made by refsToLinks stands for; null for any other link */
export function refOf(href: string | null): Ref | null {
  const match = /^\/dnd\/([a-z]+)\/([^/?#]+)\?edition=(\d{4})$/.exec(href ?? '');
  const type = match && TYPES[match[1]];
  return type && match ? { type, slug: decodeURIComponent(match[2]), version: Number(match[3]) } : null;
}

const REF = /<ref\s+type="([a-z_]+)"\s+slug="([^"]+)"\s+version="(\d{4})"\s*>([\s\S]*?)<\/ref>/g;

/**
 * Catalog HTML with its references as links (class g-ref, which the text styles and the popups find); a type with
 * no pages stays its text
 */
export function refsToLinks(html: string): string {
  return html.replace(REF, (_, type: string, slug: string, version: string, text: string) =>
    type in PATHS
      ? `<a class="g-ref" href="${refLink({ type: type as RefType, slug, version: Number(version) })}">${text}</a>`
      : text,
  );
}

/** What a reference's popup shows */
export interface RefContent {
  title: string;
  /** "Condition · 2024", "Level 3 Evocation · 1 action · 150 feet" */
  meta?: string;
  /** with its own references as plain links */
  html: string;
  link: string;
}

/** Loads a reference's entry for its popup; the app provides it (app.config.ts), the catalog text renders with it */
export const DND_REF_LOADER = new InjectionToken<(ref: Ref) => Observable<RefContent>>('Dnd Ref Loader');
