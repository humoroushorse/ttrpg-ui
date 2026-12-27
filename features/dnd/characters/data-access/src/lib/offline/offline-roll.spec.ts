import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { buildOfflineRoll, offlineDice, rollOffline } from './offline-roll';

type Sheet = DndCharacterModels.Sheet.CharacterSheet;
type Situation = DndCharacterModels.Situation.RollSituation;

const stat = (value: number) => ({ value, contributions: [] });
const sheet = {
  proficiency_bonus: stat(2),
  abilities: { str: { score: stat(16), modifier: 3 }, dex: { score: stat(14), modifier: 2 } },
  saving_throws: { dex: { ...stat(4) } },
  skills: { stealth: { ...stat(5), ability: 'dex', proficient: true, expertise: false, proficiency: 'proficient' } },
  initiative: stat(2),
  attacks: [
    {
      name: 'Longsword',
      kind: 'melee',
      ability: 'str',
      proficient: true,
      bonus: stat(5),
      damage: '1d8+3 Slashing',
      versatile: '1d10+3',
      properties: [],
    },
  ],
} as unknown as Sheet;

const situation = (extra: Partial<Situation> = {}): Situation => ({
  bonuses: [],
  modes: [],
  ...extra,
});
const bless = {
  key: 'effect:bless',
  label: 'Bless',
  die: '1d4',
  on: ['attack', 'saving_throw'],
  apply: 'always' as const,
  harmful: false,
  skippable: true,
};
const ask = (request: Parameters<typeof buildOfflineRoll>[2]['request'], extra = {}) => ({
  request,
  mode: 'normal' as const,
  use: [],
  skip: [],
  ...extra,
});

describe('buildOfflineRoll', () => {
  it('builds a skill check from the sheet, with what applies to it', () => {
    const built = buildOfflineRoll(sheet, situation({ bonuses: [bless] }), ask({ kind: 'skill', skill: 'stealth' }));
    expect(built?.purpose).toBe('Stealth check');
    // Bless is on attacks and saves, not checks
    expect(built?.terms).toEqual([
      { sign: 1, count: 1, sides: 20 },
      { sign: 1, value: 5, label: 'Bonus' },
    ]);
  });

  it('adds Bless to an attack, unless it is skipped', () => {
    const built = buildOfflineRoll(
      sheet,
      situation({ bonuses: [bless] }),
      ask({ kind: 'attack', attack: 'Longsword' }),
    );
    expect(built?.terms.at(-1)).toEqual({ sign: 1, count: 1, sides: 4, label: 'Bless' });
    expect(built?.damage).toEqual({ attack: 'Longsword', versatile: true });
    const skipped = buildOfflineRoll(
      sheet,
      situation({ bonuses: [bless] }),
      ask({ kind: 'attack', attack: 'Longsword' }, { skip: ['effect:bless'] }),
    );
    expect(skipped?.terms).toHaveLength(2);
  });

  it('leaves out once-only bonuses: an offline roll cannot spend them', () => {
    const inspiration = { ...bless, key: 'effect:bardic', die: '1d6', apply: 'offered' as const, once: true };
    const built = buildOfflineRoll(
      sheet,
      situation({ bonuses: [inspiration] }),
      ask({ kind: 'attack', attack: 'Longsword' }, { use: ['effect:bardic'] }),
    );
    expect(built?.terms).toHaveLength(2);
  });

  it('cancels advantage with disadvantage, and says why', () => {
    const poisoned = {
      key: 'condition:poisoned',
      label: 'Poisoned',
      mode: 'disadvantage' as const,
      on: ['attack', 'ability_check'],
      harmful: true,
      skippable: false,
    };
    const built = buildOfflineRoll(
      sheet,
      situation({ modes: [poisoned] }),
      ask({ kind: 'attack', attack: 'Longsword' }, { mode: 'advantage' }),
    );
    expect(built?.mode).toBe('normal');
    expect(built?.reasons).toEqual(['Disadvantage: Poisoned']);
  });

  it('adds exhaustion as the server sends it: a row like any other', () => {
    const save = ask({ kind: 'save', ability: 'dex' });
    const exhaustion = {
      key: 'exhaustion',
      label: 'Exhaustion 2',
      amount: -4,
      on: ['ability_check', 'attack', 'saving_throw'],
      apply: 'always' as const,
      harmful: true,
      skippable: false,
    };
    expect(buildOfflineRoll(sheet, situation({ bonuses: [exhaustion] }), save)?.terms.at(-1)).toEqual({
      sign: -1,
      value: 4,
      label: 'Exhaustion 2',
    });
  });
  it('fails a save a condition fails outright', () => {
    const paralyzed = {
      key: 'condition:paralyzed:fail',
      label: 'Paralyzed',
      mode: 'fail' as const,
      on: ['saving_throw:str', 'saving_throw:dex'],
      harmful: true,
      skippable: false,
    };
    const built = buildOfflineRoll(sheet, situation({ modes: [paralyzed] }), ask({ kind: 'save', ability: 'dex' }));
    expect(built?.autoFail).toBe('Paralyzed');
    expect(
      buildOfflineRoll(sheet, situation({ modes: [paralyzed] }), ask({ kind: 'save', ability: 'wis' }))?.autoFail,
    ).toBeUndefined();
  });
  it("rolls a critical hit's damage dice twice", () => {
    const built = buildOfflineRoll(
      sheet,
      null,
      ask({ kind: 'damage', attack: 'Longsword', grip: 'two_handed' }, { critical: true }),
    );
    expect(built?.terms).toEqual([
      { sign: 1, count: 2, sides: 10 },
      { sign: 1, value: 3, label: 'Bonus' },
    ]);
  });
});

describe('rollOffline', () => {
  it('keeps the higher d20 with advantage', () => {
    const built = buildOfflineRoll(sheet, null, ask({ kind: 'initiative' }, { mode: 'advantage' }));
    const dice = [4, 17];
    const rolled = rollOffline(built!, () => dice.shift() ?? 1);
    expect(rolled.total).toBe(19);
    expect(rolled.terms[0]).toMatchObject({ rolls: [4, 17], kept: 1, dropped: [0] });
  });

  it("rolls the dice line's 4d6kh3 with @DEX from the stored sheet", () => {
    const built = offlineDice(
      [
        { sign: 1, count: 4, sides: 6, keep: 'kh', keep_count: 3 },
        { sign: 1, ref: 'DEX' },
      ],
      sheet,
    );
    const dice = [2, 6, 5, 1];
    const rolled = rollOffline(built!, () => dice.shift() ?? 1);
    expect(rolled.total).toBe(6 + 5 + 2 + 2);
    expect(rolled.terms[0]?.dropped).toEqual([3]);
  });
});
