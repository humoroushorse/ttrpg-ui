import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { sharedSpaces, withSharedSpaces } from './dnd-vtt-shared-spaces';
import { describeToken, DND_VTT_SYSTEM } from './dnd-vtt.system';

type Token = VttToken<DndVttModels.Vtt.DndTokenData>;

const token = (id: string, x: number, y: number, sizeCells = 1): Token => ({
  id,
  sceneId: 's1',
  name: id,
  imageUrl: null,
  cell: { x, y },
  sizeCells,
  layer: 'tokens',
  canMove: false,
  data: {
    kind: 'marker',
    characterId: null,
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

const mapOf = (...tokens: Token[]) => new Map(tokens.map((t) => [t.id, t]));

describe('sharedSpaces', () => {
  it('marks tokens whose footprints overlap, each with the others', () => {
    const sharing = sharedSpaces(mapOf(token('Goblin', 2, 2), token('Kira', 2, 2), token('Ogre', 1, 1, 2)));
    expect(sharing.get('Goblin')).toEqual(['Kira', 'Ogre']);
    expect(sharing.get('Ogre')).toEqual(['Goblin', 'Kira']);
  });

  it('leaves alone tokens side by side, and Tiny ones', () => {
    const sharing = sharedSpaces(mapOf(token('Goblin', 2, 2), token('Kira', 3, 2), token('Rat', 2, 2, 0.5)));
    expect(sharing.size).toBe(0);
  });

  it('keeps an unchanged token as it was, so the canvas skips it', () => {
    const tokens = mapOf(token('Goblin', 2, 2), token('Kira', 2, 2), token('Scout', 5, 5));
    const first = withSharedSpaces(tokens);
    const again = withSharedSpaces(tokens);
    expect(first.get('Goblin')?.data.sharing).toEqual(['Kira']);
    expect(again.get('Goblin')).toBe(first.get('Goblin'));
    expect(first.get('Scout')).toBe(tokens.get('Scout'));
  });

  it('shows as an amber tile, and says so to screen readers', () => {
    const goblin = withSharedSpaces(mapOf(token('Goblin', 2, 2), token('Kira', 2, 2))).get('Goblin') as Token;
    expect(DND_VTT_SYSTEM.look(goblin).badges).toContainEqual(
      expect.objectContaining({ icon: 'layers', tone: 'warn', group: 'sharing' }),
    );
    expect(describeToken(goblin)).toContain('sharing a space with Kira');
  });
});
