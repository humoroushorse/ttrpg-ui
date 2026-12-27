import { titleWords } from '@ttrpg-ui/shared/util';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { choiceLabel, codeLabel, signed } from '@ttrpg-ui/features/dnd/characters/ui';

type Character = DndCharacterModels.Characters.CharacterDetail;
type Sheet = DndCharacterModels.Sheet.CharacterSheet;
type Choice = DndCharacterModels.Characters.CharacterChoice;

const { ABILITIES, SKILLS } = DndCharacterModels.Sheet;

const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 };

/** A choice point's options in words: "from Arcana, History", "any Musical Instrument" */
const pointOptions = (point: DndCharacterModels.Sheet.ChoicePoint): string => {
  if (point.text) return point.text;
  if (point.any) return `any ${point.kinds.join(' or ')}`;
  return point.from?.length ? `from ${point.from.map(codeLabel).join(', ')}` : '';
};

/** The sheet in sections, with the build's own picks next to the choice points they answer */
export const viewOf = (sheet: Sheet, character: Character) => {
  const choicesById = new Map(character.choices.map((choice) => [choice.id, choice]));
  // only picks made by the viewed level (a subclass chosen at 3 isn't there at 1)
  const picked = (kind: string): Choice | undefined =>
    character.choices.find((choice) => choice.kind === kind && choice.level <= sheet.level);
  const level = character.levels.find((entry) => entry.level === sheet.level) ?? character.levels.at(-1);
  const byLevel = new Map<number, DndCharacterModels.Sheet.Feature[]>();
  for (const feature of sheet.features) {
    byLevel.set(feature.level, [...(byLevel.get(feature.level) ?? []), feature]);
  }
  return {
    summary: [
      level ? `${level.class.name} ${sheet.level}` : `Level ${sheet.level}, no class yet`,
      picked('subclass')?.ref_name,
      picked('species')?.ref_name,
      picked('background')?.ref_name && `${picked('background')?.ref_name} background`,
    ]
      .filter(Boolean)
      .join(' · '),
    abilities: ABILITIES.map((a) => ({
      ...a,
      ...sheet.abilities[a.code],
      modifierText: signed(sheet.abilities[a.code].modifier),
    })),
    // fails: what fails it without a roll (Paralyzed), or empty
    saves: ABILITIES.map((a) => ({
      ...a,
      stat: sheet.saving_throws[a.code],
      fails: sheet.saving_throws[a.code]?.modes?.find((m) => m.mode === 'fail')?.label ?? '',
    })),
    skills: SKILLS.map((s) => ({ ...s, stat: sheet.skills[s.code] })).filter((s) => s.stat),
    speeds: Object.entries(sheet.speed).map(([kind, stat]) => ({ label: `${titleWords(kind)} speed`, stat })),
    senses: Object.entries(sheet.senses).map(([kind, stat]) => ({ label: titleWords(kind), stat })),
    passive: Object.entries(sheet.passive).map(([kind, stat]) => ({ label: `Passive ${titleWords(kind)}`, stat })),
    features: [...byLevel.entries()].sort(([a], [b]) => a - b).map(([lvl, features]) => ({ level: lvl, features })),
    proficiencies: Object.entries(sheet.proficiencies)
      .filter(([, list]) => list.length)
      .map(([kind, list]) => ({ kind: titleWords(kind), list: list.join(', ') })),
    // left out of the sheet when there's no class
    classTable: Object.entries(sheet.class_table ?? {}).map(([column, value]) => ({ column, value })),
    choicePoints: sheet.choice_points.map((p) => ({
      ...p,
      open: p.chosen < p.count,
      options: pointOptions(p),
      picks: (p.choice_ids ?? [])
        .map((id) => choicesById.get(id))
        .filter((c): c is Choice => !!c)
        .map(choiceLabel),
    })),
    issues: [...sheet.issues].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]),
    prepared: character.prepared_spells,
  };
};

export type SheetView = ReturnType<typeof viewOf>;
