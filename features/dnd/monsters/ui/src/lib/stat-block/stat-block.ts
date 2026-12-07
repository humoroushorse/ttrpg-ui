import { DndMonsterModels } from '@ttrpg-ui/features/dnd/monsters/models';

type Monster = DndMonsterModels.Monsters.MonsterSchema;
type StatBlock = DndMonsterModels.Monsters.StatBlock;
type Entry = DndMonsterModels.Monsters.StatBlockEntry;

/** A labelled line ("AC 17 (natural armor)") */
export interface StatLine {
  label: string;
  text: string;
  /** skills are stored lower case ("stealth +6") */
  titleCase?: boolean;
}

export interface StatSection {
  label: string;
  intro: string | null;
  entries: readonly Entry[];
}

export interface AbilityRow {
  ability: DndMonsterModels.Monsters.Ability;
  score: number;
  modifier: string;
  save: string;
}

const signed = (n: number): string => (n >= 0 ? `+${n}` : `${n}`);
const abilityModifier = (score: number): number => Math.floor((score - 10) / 2);
const list = (items: readonly string[] | undefined): string => (items ?? []).join(', ');
const titleCase = (text: string): string => text.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());

/** "Small Fey (Goblinoid), Chaotic Neutral" */
export function kindLine(monster: Monster): string {
  const subtypes = monster.creature_subtypes.length ? ` (${titleCase(monster.creature_subtypes.join(', '))})` : '';
  const alignment = monster.alignment ? `, ${monster.alignment}` : '';
  return `${monster.size.join(' or ')} ${monster.creature_type}${subtypes}${alignment}`;
}

/** AC, initiative, HP, speed */
export function defenseLines(monster: Monster): StatLine[] {
  const lines: StatLine[] = [];
  if (monster.armor_class !== null) {
    const how = monster.armor_class_text ? ` (${monster.armor_class_text})` : '';
    lines.push({ label: 'AC', text: `${monster.armor_class}${how}` });
  }
  if (monster.initiative_bonus !== null) {
    const score = monster.initiative_score !== null ? ` (${monster.initiative_score})` : '';
    lines.push({ label: 'Initiative', text: `${signed(monster.initiative_bonus)}${score}` });
  }
  if (monster.hit_points !== null) {
    const dice = monster.hit_dice ?? monster.hit_points_text;
    lines.push({ label: 'HP', text: `${monster.hit_points}${dice ? ` (${dice})` : ''}` });
  }
  const speed = speedText(monster.stat_block);
  if (speed) lines.push({ label: 'Speed', text: speed });
  return lines;
}

/** The scores it lists, with modifiers and saves (a save without proficiency is the modifier) */
export function abilityRows(block: StatBlock): AbilityRow[] {
  const scores = block.ability_scores ?? {};
  return DndMonsterModels.Monsters.ABILITIES.filter((a) => scores[a] !== undefined).map((ability) => {
    const score = scores[ability] ?? 10;
    const modifier = signed(abilityModifier(score));
    return { ability, score, modifier, save: block.saving_throws?.[ability] ?? modifier };
  });
}

/** Skills through CR, leaving out the empty ones */
export function detailLines(monster: Monster): StatLine[] {
  const block = monster.stat_block;
  const skills = Object.entries(block.skills ?? {}).map(([skill, bonus]) => `${skill} ${bonus}`);
  const senses = [...(block.senses ?? [])];
  if (monster.passive_perception !== null) senses.push(`Passive Perception ${monster.passive_perception}`);
  const immunities = [list(block.damage_immunities), list(block.condition_immunities)].filter(Boolean).join('; ');
  const reward = [
    monster.xp !== null && `XP ${monster.xp}`,
    monster.proficiency_bonus !== null && `PB ${signed(monster.proficiency_bonus)}`,
  ]
    .filter(Boolean)
    .join('; ');
  const lines: StatLine[] = [
    { label: 'Skills', text: skills.join(', '), titleCase: true },
    { label: 'Vulnerabilities', text: list(block.damage_vulnerabilities) },
    { label: 'Resistances', text: list(block.damage_resistances) },
    { label: 'Immunities', text: immunities },
    { label: 'Gear', text: list(block.gear) },
    { label: 'Senses', text: senses.join(', ') },
    { label: 'Languages', text: list(block.languages) || 'None' },
    {
      label: 'CR',
      text: monster.challenge_rating ? `${monster.challenge_rating}${reward ? ` (${reward})` : ''}` : '',
    },
  ];
  return lines.filter((line) => line.text);
}

/** Traits through legendary actions, leaving out the empty ones */
export function statSections(block: StatBlock): StatSection[] {
  const uses = block.legendary_action_uses;
  const sections: StatSection[] = [
    { label: 'Traits', intro: null, entries: block.traits ?? [] },
    { label: 'Actions', intro: null, entries: block.actions ?? [] },
    { label: 'Spellcasting', intro: null, entries: block.spellcasting ?? [] },
    { label: 'Bonus Actions', intro: null, entries: block.bonus_actions ?? [] },
    { label: 'Reactions', intro: null, entries: block.reactions ?? [] },
    {
      label: 'Legendary Actions',
      intro: block.legendary_action_intro ?? (uses ? `Legendary Action Uses: ${uses}.` : null),
      entries: block.legendary_actions ?? [],
    },
  ];
  return sections.filter((section) => section.entries.length);
}

function speedText(block: StatBlock): string {
  const modes: [string, number | null | undefined][] = [
    ['', block.speed_walk],
    ['Burrow', block.speed_burrow],
    ['Climb', block.speed_climb],
    ['Fly', block.speed_fly],
    ['Swim', block.speed_swim],
  ];
  const parts = modes
    .filter(([label, feet]) => (feet ?? 0) > 0 || (label === '' && feet === 0))
    .map(([label, feet]) => {
      const hover = label === 'Fly' && block.can_hover ? ' (hover)' : '';
      return `${label ? `${label} ` : ''}${feet} ft.${hover}`;
    });
  if (block.speed_notes) parts.push(block.speed_notes);
  return parts.join(', ');
}
