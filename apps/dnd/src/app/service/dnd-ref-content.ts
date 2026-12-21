import { Injector } from '@angular/core';
import { map, Observable } from 'rxjs';
import { titleWords } from '@ttrpg-ui/shared/util';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';
import { DndConditionApiService } from '@ttrpg-ui/features/dnd/conditions/data-access';
import { DndGlossaryApiService } from '@ttrpg-ui/features/dnd/glossary/data-access';
import { DndSpellApiService } from '@ttrpg-ui/features/dnd/spells/data-access';
import { DndSpellModels } from '@ttrpg-ui/features/dnd/spells/models';
type Ref = DndCatalogModels.Refs.Ref;
type RefContent = DndCatalogModels.Refs.RefContent;
type Level = { level: number; effect: string };
const { refLink, refsToLinks } = DndCatalogModels.Refs;
const { levelSchool, bodyHtml, components } = DndSpellModels.SpellText;
const escapeHtml = (text: string): string =>
  text.replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character] ?? '');
/** The entry page's table by level (Exhaustion, Breaking Objects), so the popup is the whole entry */
const levelsHtml = (levels: Level[], levelLabel: string, effectLabel: string): string =>
  levels.length
    ? `<table class="g-table"><thead><tr><th>${levelLabel}</th><th>${effectLabel}</th></tr></thead><tbody>${levels
        .map((row) => `<tr><td>${row.level}</td><td>${escapeHtml(row.effect)}</td></tr>`)
        .join('')}</tbody></table>`
    : '';
/** A reference's entry, worded for its popup */
export function refContent(injector: Injector, ref: Ref): Observable<RefContent> {
  const request = { slug: ref.slug, edition: String(ref.version) };
  const link = refLink(ref);
  switch (ref.type) {
    case 'condition':
      return injector
        .get(DndConditionApiService)
        .getVersions(request)
        .pipe(
          map(({ entry }) => ({
            title: entry.name,
            meta: `Condition · ${entry.dnd_version_year}`,
            html: refsToLinks(entry.description) + levelsHtml(entry.levels, 'Level', 'Effect'),
            link,
          })),
        );
    case 'glossary':
      return injector
        .get(DndGlossaryApiService)
        .getVersions(request)
        .pipe(
          map(({ entry }) => ({
            title: entry.name,
            meta: `${titleWords(entry.category)} · ${entry.dnd_version_year}`,
            html: refsToLinks(entry.description) + levelsHtml(entry.levels, 'AC', 'Substance'),
            link,
          })),
        );
    case 'spell':
      return injector
        .get(DndSpellApiService)
        .getVersions(request)
        .pipe(
          map(({ entry }) => ({
            title: entry.name,
            meta: [
              levelSchool(entry),
              entry.casting_time,
              entry.range,
              components(entry),
              entry.duration,
              entry.dnd_version_year,
            ].join(' · '),
            html: refsToLinks(bodyHtml(entry)),
            link,
          })),
        );
  }
}
