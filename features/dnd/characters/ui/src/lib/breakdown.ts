import { titleWords } from '@ttrpg-ui/shared/util';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';

type Stat = DndCharacterModels.Sheet.Stat;
type Contribution = DndCharacterModels.Sheet.Contribution;
type Choice = DndCharacterModels.Characters.CharacterChoice;

/** +3, -1, +0 */
export const signed = (value: number): string => (value < 0 ? `${value}` : `+${value}`);

/** "Background: Soldier +2", "Gauntlets of Ogre Power: becomes 19 (at least 19)" */
const contributionLine = (contribution: Contribution, isBonus: boolean): string => {
  const { value, op, source, note } = contribution;
  const amount =
    {
      base: isBonus ? signed(value) : `${value}`,
      add: signed(value),
      set: `becomes ${value}`,
      min: `at least ${value}`,
      max: `at most ${value}`,
    }[op] ?? `${op} ${value}`;
  return `${source}: ${amount}${note ? ` (${note})` : ''}`;
};

/** "Bless: +1d4", "Bardic Inspiration: +1d6, offered, once" */
const bonusLine = (bonus: DndCharacterModels.Situation.RollBonus): string => {
  const amount = bonus.die
    ? bonus.die.startsWith('-')
      ? `−${bonus.die.slice(1)}`
      : `+${bonus.die}`
    : signed(bonus.amount ?? 0);
  const notes = [bonus.apply === 'offered' ? 'offered' : '', bonus.once ? 'once' : ''].filter(Boolean);
  return `${bonus.label}: ${amount}${notes.length ? `, ${notes.join(', ')}` : ''}`;
};

/** "Poisoned: disadvantage", "Paralyzed: fails" */
const modeLine = (mode: DndCharacterModels.Situation.RollModeSource): string =>
  `${mode.label}: ${mode.mode === 'fail' ? 'fails' : mode.mode}${mode.offered ? ', offered' : ''}`;

/**
 * A number's breakdown as tooltip lines: the total, what makes it up, what doesn't apply right
 * now, and what gives advantage or disadvantage. `isBonus` writes the base as +3 (skills, saves).
 */
export const breakdownText = (label: string, stat: Stat, isBonus = false): string => {
  const lines = [`${label}: ${isBonus ? signed(stat.value) : stat.value}`];
  lines.push(...stat.contributions.map((c) => contributionLine(c, isBonus)));
  if (stat.inactive?.length) {
    lines.push('Not applied:', ...stat.inactive.map((c) => `  ${contributionLine(c, isBonus)}`));
  }
  if (stat.advantage?.length) lines.push(`Advantage: ${stat.advantage.join(', ')}`);
  if (stat.disadvantage?.length) lines.push(`Disadvantage: ${stat.disadvantage.join(', ')}`);
  if (stat.roll && stat.roll !== 'normal' && !stat.advantage?.length && !stat.disadvantage?.length) {
    lines.push(titleWords(stat.roll));
  }
  const rows = [...(stat.bonuses ?? []).map(bonusLine), ...(stat.modes ?? []).map(modeLine)];
  if (rows.length) lines.push('When rolled:', ...rows.map((row) => `  ${row}`));
  return lines.join('\n');
};

const ABILITY_NAMES = Object.fromEntries(DndCharacterModels.Sheet.ABILITIES.map((a) => [a.code, a.name.slice(0, 3)]));

const SKILL_NAMES = Object.fromEntries(DndCharacterModels.Sheet.SKILLS.map((s) => [s.code, s.name]));

/** A code as the book writes it: sleight_of_hand -> Sleight of Hand, half_up -> Half Up */
export const codeLabel = (code: string): string => SKILL_NAMES[code] ?? titleWords(code);

/** What a choice picked, in words: "Human", "Arcana", "+2 Cha, +1 Dex", "Int", "High Elf" */
export const choiceLabel = (choice: Choice): string => {
  if (choice.ref_name) return choice.ref_name;
  const value = choice.value ?? {};
  const increases = value['increases'] as Record<string, number> | undefined;
  if (increases) {
    return Object.entries(increases)
      .map(([ability, n]) => `${signed(n)} ${ABILITY_NAMES[ability] ?? ability}`)
      .join(', ');
  }
  const ability = value['ability'] as string | undefined;
  if (ability) return ABILITY_NAMES[ability] ?? ability;
  const picked = Object.values(value).find((v) => typeof v === 'string') as string | undefined;
  return picked ? codeLabel(picked) : choice.kind;
};
