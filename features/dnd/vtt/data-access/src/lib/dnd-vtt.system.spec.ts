import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { describeToken, DND_VTT_SYSTEM } from './dnd-vtt.system';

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
    health: null,
    combat: null,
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
