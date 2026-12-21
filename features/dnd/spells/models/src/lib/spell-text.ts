import { SpellSchema } from './spells';
/** How the spell's book words it; the spell page and the spell's popup both show it */
const capitalize = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);
const ordinal = (value: number): string =>
  `${value}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[value] ?? 'th'}`;
/** "3rd-level evocation (ritual)" (2014), "Level 3 Evocation" (2024) */
export const levelSchool = (spell: SpellSchema): string => {
  if (spell.dnd_version_year >= 2024) {
    const school = capitalize(spell.school);
    return spell.level === 0 ? `${school} Cantrip` : `Level ${spell.level} ${school}`;
  }
  const line =
    spell.level === 0 ? `${capitalize(spell.school)} cantrip` : `${ordinal(spell.level)}-level ${spell.school}`;
  return spell.is_ritual ? `${line} (ritual)` : line;
};
/** The book's upcast heading, by edition */
const higherLevelsLead = (spell: SpellSchema): string => {
  if (spell.dnd_version_year < 2024) return 'At Higher Levels.';
  return spell.level === 0 ? 'Cantrip Upgrade.' : 'Using a Higher-Level Spell Slot.';
};
/** Description, then the upcast paragraph, as one HTML string so `.g-prose` spaces them as siblings */
export const bodyHtml = (spell: SpellSchema): string =>
  spell.at_higher_levels
    ? `${spell.description}<p><strong><em>${higherLevelsLead(spell)}</em></strong> ${spell.at_higher_levels}</p>`
    : spell.description;
/** "V, S, M (a bit of bat fur)" */
export const components = (spell: SpellSchema): string =>
  [
    spell.has_verbal_component && 'V',
    spell.has_somatic_component && 'S',
    spell.has_material_component && (spell.materials ? `M (${spell.materials})` : 'M'),
  ]
    .filter(Boolean)
    .join(', ') || 'None';
