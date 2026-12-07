import { titleWords } from '@ttrpg-ui/shared/util';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { signed } from './breakdown';

type Sheet = DndCharacterModels.Sheet.CharacterSheet;
type Stat = DndCharacterModels.Sheet.Stat;

/** One difference between two sheets, in words: "Charisma 15 -> 17", "New pick: Feat: Musician (tools)" */
export interface SheetChange {
  label: string;
  from?: string;
  to?: string;
  /** a list change: what was added or removed */
  note?: string;
}

/** A granted spell's name: a picked one has its name, a fixed one only its slug (dancing-lights) */
export const spellName = (spell: DndCharacterModels.Sheet.GrantedSpell): string =>
  spell.name ?? (spell.spell ? titleWords(spell.spell) : '?');

const statText = (stat: Stat | undefined, isBonus: boolean): string | undefined =>
  stat === undefined ? undefined : isBonus ? signed(stat.value) : `${stat.value}`;

/** A spell limit's number: "4" */
const limitText = (limit: DndCharacterModels.Sheet.SpellLimit | null | undefined): string =>
  limit ? `${limit.limit}` : '';

/** The slots by spell level: "1st 4, 2nd 2"; pact slots as "2 at 3rd" */
const slotsText = (spellcasting: DndCharacterModels.Sheet.Spellcasting | null | undefined): string => {
  if (!spellcasting) return '';
  const ordinal = (level: number) => `${level}${level === 1 ? 'st' : level === 2 ? 'nd' : level === 3 ? 'rd' : 'th'}`;
  const slots = spellcasting.slots.flatMap((n, i) => (n ? [`${ordinal(i + 1)} ${n}`] : []));
  if (spellcasting.pact_slots) {
    slots.push(`${spellcasting.pact_slots} pact at ${ordinal(spellcasting.pact_slot_level ?? 1)}`);
  }
  return slots.join(', ');
};

/**
 * What changes between two sheets: numbers, features, proficiencies, and the picks the build asks
 * for. A preview's diff against the saved sheet shows what a pick does before it's saved.
 */
export const sheetChanges = (before: Sheet, after: Sheet): SheetChange[] => {
  const changes: SheetChange[] = [];
  const number = (label: string, was: Stat | undefined, now: Stat | undefined, isBonus = false) => {
    const from = statText(was, isBonus);
    const to = statText(now, isBonus);
    if (from !== to) changes.push({ label, from: from ?? '—', to: to ?? '—' });
  };
  const map = (
    label: (key: string) => string,
    was: Record<string, Stat>,
    now: Record<string, Stat>,
    isBonus = false,
  ) => {
    for (const key of new Set([...Object.keys(was), ...Object.keys(now)])) {
      number(label(key), was[key], now[key], isBonus);
    }
  };

  const text = (label: string, was: string, now: string) => {
    if (was !== now) changes.push({ label, from: was || '—', to: now || '—' });
  };

  text('Level', `${before.level}`, `${after.level}`);
  text('Hit dice', before.hit_points.hit_dice, after.hit_points.hit_dice);
  for (const { code, name } of DndCharacterModels.Sheet.ABILITIES) {
    number(name, before.abilities[code]?.score, after.abilities[code]?.score);
  }
  number('Armor Class', before.armor_class, after.armor_class);
  number('Max HP', before.hit_points.max, after.hit_points.max);
  number('Initiative', before.initiative, after.initiative, true);
  number('Proficiency bonus', before.proficiency_bonus, after.proficiency_bonus, true);
  map((k) => `${titleWords(k)} speed`, before.speed, after.speed);
  map((k) => titleWords(k), before.senses, after.senses);
  map((k) => `${titleWords(k)} save`, before.saving_throws, after.saving_throws, true);
  const skillNames = Object.fromEntries(DndCharacterModels.Sheet.SKILLS.map((s) => [s.code, s.name]));
  map((k) => skillNames[k] ?? titleWords(k), before.skills, after.skills, true);
  map((k) => `Passive ${titleWords(k)}`, before.passive, after.passive);
  if (before.size !== after.size) changes.push({ label: 'Size', from: before.size || '—', to: after.size || '—' });
  number('Spell save DC', before.spellcasting?.save_dc, after.spellcasting?.save_dc);
  number('Spell attack', before.spellcasting?.attack, after.spellcasting?.attack, true);
  text('Cantrips', limitText(before.spellcasting?.cantrips), limitText(after.spellcasting?.cantrips));
  text('Prepared spells', limitText(before.spellcasting?.prepared), limitText(after.spellcasting?.prepared));
  text('Spell slots', slotsText(before.spellcasting), slotsText(after.spellcasting));
  for (const key of new Set([...Object.keys(before.class_table ?? {}), ...Object.keys(after.class_table ?? {})])) {
    text(key, `${before.class_table?.[key] ?? ''}`, `${after.class_table?.[key] ?? ''}`);
  }

  const list = (label: string, was: string[], now: string[]) => {
    const added = now.filter((x) => !was.includes(x));
    const removed = was.filter((x) => !now.includes(x));
    if (added.length) changes.push({ label, note: `+ ${added.join(', ')}` });
    if (removed.length) changes.push({ label, note: `− ${removed.join(', ')}` });
  };
  const featureNames = (sheet: Sheet) => sheet.features.map((f) => `${f.name} (${f.source})`);
  list('Features', featureNames(before), featureNames(after));
  for (const kind of DndCharacterModels.Sheet.PROFICIENCY_KINDS) {
    list(`${titleWords(kind)} proficiencies`, before.proficiencies[kind] ?? [], after.proficiencies[kind] ?? []);
  }
  const spellNames = (sheet: Sheet) => sheet.spells.map(spellName);
  list('Spells from feats and traits', spellNames(before), spellNames(after));
  const pointNames = (sheet: Sheet) =>
    sheet.choice_points.map((p) => `${p.source}: ${p.kinds.join(' or ')}${p.count > 1 ? ` ×${p.count}` : ''}`);
  list('Picks asked for', pointNames(before), pointNames(after));
  const issueNames = (sheet: Sheet) => sheet.issues.map((issue) => issue.message);
  list('Issues', issueNames(before), issueNames(after));
  return changes;
};
