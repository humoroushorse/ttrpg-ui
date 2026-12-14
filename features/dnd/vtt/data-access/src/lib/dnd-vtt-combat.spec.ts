import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { applyEncounterEvent, diceNotice, endedNotice, followFight, withCombat } from './dnd-vtt-combat';
import { combatBadges, DND_VTT_SYSTEM } from './dnd-vtt.system';

type Combatant = DndVttModels.Vtt.VttCombatantSchema;
type Encounter = DndVttModels.Vtt.VttEncounterSchema;

const combatant = (id: string, more: Partial<Combatant> = {}): Combatant => ({
  id,
  token_id: `t-${id}`,
  initiative: null,
  rolled: false,
  reaction_used: false,
  hidden: false,
  can_act: false,
  ...more,
});

const fight = (more: Partial<Encounter> = {}): Encounter => ({
  id: 'e1',
  scene_id: 's1',
  round: 1,
  turn_combatant_id: 'a',
  turn_seq: 10,
  combatants: [combatant('a'), combatant('b'), combatant('c')],
  ...more,
});

const token = (
  id: string,
  name: string,
  characterId: string | null = null,
): VttToken<DndVttModels.Vtt.DndTokenData> => ({
  id,
  sceneId: 's1',
  name,
  imageUrl: null,
  cell: { x: 0, y: 0 },
  sizeCells: 1,
  layer: 'tokens',
  canMove: false,
  data: {
    kind: characterId ? 'character' : 'marker',
    characterId,
    controllerCharacterId: null,
    number: null,
    disposition: 'hostile',
    playerName: null,
    playerDisposition: null,
    monsterId: null,
    seenBy: 'everyone',
    away: false,
    awayIn: [],
    health: null,
    combat: null,
    casts: null,
  },
});

const ids = (encounter: Encounter | null) => encounter?.combatants.map((c) => c.id);

describe('applyEncounterEvent', () => {
  it("starts and ends a fight, and ignores another fight's events", () => {
    const started = applyEncounterEvent(null, 'encounter.started', { encounter: fight() });
    expect(ids(started)).toEqual(['a', 'b', 'c']);
    expect(applyEncounterEvent(started, 'encounter.ended', { encounter_id: 'other', rounds: 2 })).toBe(started);
    expect(applyEncounterEvent(started, 'encounter.ended', { encounter_id: 'e1', rounds: 2 })).toBeNull();
  });

  it('adds, changes, removes and reorders combatants', () => {
    const next = applyEncounterEvent(fight(), 'encounter.updated', {
      encounter_id: 'e1',
      combatants: [combatant('b', { rolled: true }), combatant('d')],
      removed: ['c'],
      order: ['d', 'a', 'b'],
    });
    expect(ids(next)).toEqual(['d', 'a', 'b']);
    expect(next?.combatants.find((c) => c.id === 'b')?.rolled).toBe(true);
  });

  it('keeps the order when none is sent, and a removed current turn shows no turn', () => {
    const next = applyEncounterEvent(fight(), 'encounter.updated', {
      encounter_id: 'e1',
      combatants: [],
      removed: ['a'],
    });
    expect(ids(next)).toEqual(['b', 'c']);
    expect(next?.turn_combatant_id).toBeNull();
  });

  it('turns: round, turn, turn_seq, and the reaction cleared or given back', () => {
    const used = fight({ combatants: [combatant('a'), combatant('b', { reaction_used: true })] });
    const next = applyEncounterEvent(used, 'encounter.turned', {
      encounter_id: 'e1',
      round: 1,
      turn_combatant_id: 'b',
      turn_seq: 12,
      back: false,
      reaction_cleared: 'b',
      ended: [],
    });
    expect([next?.turn_combatant_id, next?.turn_seq, next?.combatants[1].reaction_used]).toEqual(['b', 12, false]);
    const back = applyEncounterEvent(next, 'encounter.turned', {
      encounter_id: 'e1',
      round: 1,
      turn_combatant_id: 'a',
      turn_seq: 10,
      back: true,
      reaction_restored: 'b',
      ended: [],
    });
    expect([back?.turn_combatant_id, back?.combatants[1].reaction_used]).toEqual(['a', true]);
  });

  it("leaves a hidden combatant's look as players last saw it", () => {
    const look = { kind: 'marker', character_id: null, name: '', number: 3, disposition: 'hostile' } as const;
    const hidden = fight({
      combatants: [combatant('a', { hidden: true, reaction_used: true, look: { ...look, image_url: null } })],
    });
    const next = applyEncounterEvent(hidden, 'encounter.turned', {
      encounter_id: 'e1',
      round: 2,
      turn_combatant_id: 'a',
      turn_seq: 20,
      back: false,
      reaction_cleared: 'a',
      ended: [],
    });
    expect(next?.combatants[0].reaction_used).toBe(true);
  });
});

describe('followFight', () => {
  const mine = fight({ id: 'e2', scene_id: 's2', combatants: [combatant('m', { can_act: true }), combatant('x')] });
  it('takes a fight elsewhere that starts, and lets it go when it ends', () => {
    const followed = followFight([], 'encounter.started', { encounter: mine });
    expect(followed.map((f) => f.id)).toEqual(['e2']);
    expect(followFight(followed, 'encounter.ended', { encounter_id: 'e2', rounds: 2 })).toEqual([]);
  });
  it('follows its turns, and drops it once theirs leaves', () => {
    const turned = followFight([mine], 'encounter.turned', {
      encounter_id: 'e2',
      round: 1,
      turn_combatant_id: 'm',
      turn_seq: 7,
      back: false,
      ended: [],
    });
    expect(turned[0]?.turn_combatant_id).toBe('m');
    expect(followFight(turned, 'encounter.updated', { encounter_id: 'e2', combatants: [], removed: ['m'] })).toEqual(
      [],
    );
  });
});

describe('withCombat', () => {
  const tokens = new Map([
    ['t-a', token('t-a', 'Goblin #1')],
    ['t-b', token('t-b', 'Goblin #2')],
    ['t-x', token('t-x', 'Barrel')],
  ]);

  it('marks whose turn it is and spent reactions, and leaves the rest as they were', () => {
    const encounter = fight({ combatants: [combatant('a'), combatant('b', { reaction_used: true })] });
    const shown = withCombat(tokens, encounter);
    expect(shown.get('t-a')?.data.combat).toEqual({ turn: true, reactionUsed: false });
    expect(shown.get('t-b')?.data.combat).toEqual({ turn: false, reactionUsed: true });
    expect(shown.get('t-x')).toBe(tokens.get('t-x'));
    expect(withCombat(tokens, encounter).get('t-a')).toBe(shown.get('t-a'));
    expect(withCombat(tokens, null)).toBe(tokens);
  });

  it('draws the turn ring and the reaction tile', () => {
    const shown = withCombat(tokens, fight({ combatants: [combatant('a', { reaction_used: true })] }));
    const look = DND_VTT_SYSTEM.look(shown.get('t-a') as VttToken<DndVttModels.Vtt.DndTokenData>);
    expect([look.emphasis, look.badges[0]?.group]).toEqual(['bad', 'combat']);
    expect(combatBadges(null)).toEqual([]);
  });
});

describe('endedNotice', () => {
  it('names the token it ended on, by token or by character', () => {
    const tokens = new Map([
      ['t1', token('t1', 'Goblin #1')],
      ['t2', token('t2', 'Kira', 'kira')],
    ]);
    expect(
      endedNotice(
        [
          { token_id: 't1', effect_id: '1', name: 'Faerie Fire' },
          { character_id: 'kira', effect_id: '2', name: 'Bless' },
          { character_id: 'away', effect_id: '3', name: 'Shield' },
        ],
        tokens,
      ),
    ).toBe('Faerie Fire ended on Goblin #1. Bless ended on Kira. Shield ended.');
    expect(endedNotice([], tokens)).toBeNull();
  });
});

describe('roundsLeft', () => {
  const { roundsLeft } = DndVttModels.Vtt;
  const deadline = (round: number, combatantId: string | null): DndVttModels.Vtt.VttEffectDeadlineSchema => ({
    encounter_id: 'e1',
    round,
    combatant_id: combatantId,
    at: 'start',
  });

  it("counts the anchor's turns still to come, as the server does", () => {
    // b's turn, round 3: Bless on b for 10 rounds ends in round 13
    const now = fight({ round: 3, turn_combatant_id: 'b' });
    expect(roundsLeft(deadline(13, 'b'), now)).toBe(10);
    // c's turn is still to come this round, so a deadline this round has 1 left
    expect(roundsLeft(deadline(3, 'c'), now)).toBe(1);
    expect(roundsLeft(deadline(4, 'a'), now)).toBe(1);
    expect(roundsLeft(deadline(5, null), now)).toBe(2);
    expect(roundsLeft(deadline(10, 'a'), fight({ round: 0, turn_combatant_id: null }))).toBe(10);
    expect(roundsLeft({ ...deadline(5, 'a'), encounter_id: 'other' }, now)).toBeNull();
  });
});

describe('diceNotice', () => {
  const tokens = new Map([['t-a', token('t-a', 'Kira')]]);
  const updated = (combatants: Combatant[]) => ({ encounter_id: 'e1', combatants, removed: [] });

  it('says both dice of a roll with advantage or disadvantage', () => {
    const rolled = combatant('a', { roll: 17, dice: [4, 17], initiative: 19, rolled: true });
    expect(diceNotice('encounter.updated', updated([rolled]), tokens)).toBe(
      'Kira rolled 4 and 17 for initiative and kept 17.',
    );
  });

  it('says nothing for one die, or another event', () => {
    const rolled = combatant('a', { roll: 12, initiative: 14, rolled: true });
    expect(diceNotice('encounter.updated', updated([rolled]), tokens)).toBeNull();
    expect(diceNotice('encounter.turned', updated([]), tokens)).toBeNull();
  });
});
