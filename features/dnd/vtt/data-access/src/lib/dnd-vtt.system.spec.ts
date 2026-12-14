import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { describeToken, DND_VTT_SYSTEM, healthBadges, tokenStatuses } from './dnd-vtt.system';

type Data = DndVttModels.Vtt.DndTokenData;
type Effect = DndVttModels.Vtt.VttEffectSchema;

const effect = (name: string, polarity: DndVttModels.Vtt.DndPolarity, key = false): Effect =>
  ({ id: name, name, kind: 'condition', polarity, key }) as Effect;

const token = (data: Partial<Data> = {}, layer: VttToken['layer'] = 'tokens'): VttToken<Data> => ({
  id: 't1',
  sceneId: 's1',
  name: 'Goblin #3',
  imageUrl: null,
  cell: { x: 6, y: 3 },
  sizeCells: 1,
  layer,
  canMove: false,
  data: {
    kind: 'marker',
    characterId: null,
    controllerCharacterId: null,
    number: 3,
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
    ...data,
  },
});

describe('describeToken', () => {
  it('says its side alone when nothing else shows', () => {
    expect(describeToken(token())).toBe('hostile');
  });

  it('says what its badges and ring show, key effects first, then bad, then good', () => {
    const health: DndVttModels.Vtt.VttTokenHealthSchema = {
      cue: 'bloodied',
      effects: [effect('Bless', 'good'), effect('Poisoned', 'bad'), effect('Prone', 'bad', true)],
      exhaustion: 2,
      concentrating_on: 'Hex',
    };
    expect(describeToken(token({ health, combat: { turn: true, reactionUsed: true } }, 'gm'))).toBe(
      'hostile, bloodied, Prone, Poisoned, Bless, exhaustion 2, concentrating on Hex, their turn, reaction used, hidden from players',
    );
  });

  it('says a locked bar plainly', () => {
    expect(describeToken(token({ health: { cue: 'hidden', effects: [], exhaustion: 0 } }))).toBe(
      'hostile, health unknown',
    );
  });
});

describe('who sees a token', () => {
  const invisible: DndVttModels.Vtt.VttTokenHealthSchema = {
    cue: 'healthy',
    effects: [{ ...effect('Invisible', 'good'), condition: 'invisible' }],
    exhaustion: 0,
  };

  it('draws an invisible character or summon as a ghost with the eye-off mark, for everyone who sees it', () => {
    const look = DND_VTT_SYSTEM.look(token({ kind: 'character', characterId: 'c1', health: invisible }));
    expect([look.dim, look.hiddenMark]).toEqual([true, true]);
  });

  it("doesn't ghost an invisible monster: who sees it is the DM's pick", () => {
    const look = DND_VTT_SYSTEM.look(token({ health: invisible }));
    expect([look.dim, look.hiddenMark]).toEqual([false, false]);
  });

  it('marks a token only its players see, without fading it', () => {
    const look = DND_VTT_SYSTEM.look(token({ seenBy: 'players_of_it' }));
    expect([look.dim, look.hiddenMark]).toEqual([false, true]);
    expect(describeToken(token({ seenBy: 'players_of_it' }))).toBe('hostile, only its players see it');
  });

  it('says a character on the DM layer is still seen by its players', () => {
    expect(describeToken(token({ kind: 'character', characterId: 'c1' }, 'gm'))).toBe(
      'hostile, only its players see it',
    );
    expect(describeToken(token({}, 'gm'))).toBe('hostile, hidden from players');
  });
});

describe('an away token', () => {
  it('is faded, without the hidden mark, and says so', () => {
    const away = token({ kind: 'character', characterId: 'c1', disposition: 'party', away: true });
    const look = DND_VTT_SYSTEM.look(away);
    expect([look.dim, look.hiddenMark]).toEqual([true, false]);
    expect(describeToken(away)).toBe('party, away');
  });
});

describe('the same status from several sources', () => {
  const poisoned = (id: string, key = false): Effect => ({
    ...effect('Poisoned', 'bad', key),
    id,
    condition: 'poisoned',
  });
  const spell = (id: string, name: string): Effect => ({ ...effect(name, 'good'), id, kind: 'spell' });
  const health = (effects: Effect[]): DndVttModels.Vtt.VttTokenHealthSchema => ({
    cue: 'healthy',
    effects,
    exhaustion: 0,
  });
  const effectTiles = (effects: Effect[]) => healthBadges(health(effects)).filter((b) => b.group === 'effects');

  it('is one status: a condition by its code, a spell by its name whatever its case', () => {
    const statuses = tokenStatuses([poisoned('p1'), spell('b1', 'Bless'), poisoned('p2'), spell('b2', 'bless ')]);
    expect(statuses.map((s) => [s.first.name, s.effects.map((e) => e.id)])).toEqual([
      ['Poisoned', ['p1', 'p2']],
      ['Bless', ['b1', 'b2']],
    ]);
  });

  it('is key, and first, when any of its sources is', () => {
    const [first] = tokenStatuses([spell('b1', 'Bless'), poisoned('p1'), poisoned('p2', true)]);
    expect([first.first.id, first.key, first.effects.length]).toEqual(['p2', true, 2]);
  });

  it('takes one tile on the token, and the "+n" counts statuses', () => {
    expect(effectTiles([poisoned('p1'), poisoned('p2'), poisoned('p3')])).toHaveLength(1);
    const many = ['Blinded', 'Charmed', 'Deafened', 'Frightened', 'Grappled', 'Prone'].map((name) =>
      effect(name, 'bad'),
    );
    const tiles = effectTiles([...many, effect('Prone', 'bad')]);
    expect(tiles.map((t) => t.value).slice(4)).toEqual(['+2']);
  });

  it('says how many sources to a screen reader', () => {
    expect(describeToken(token({ health: health([poisoned('p1'), poisoned('p2')]) }))).toBe(
      'hostile, healthy, Poisoned (2 sources)',
    );
  });
});
