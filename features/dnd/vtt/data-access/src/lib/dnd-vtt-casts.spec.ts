import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { bearingOf, castGhost, distanceFeet } from './dnd-vtt-cast-geometry';
import { castMarks, castSide, withCastMarks } from './dnd-vtt-cast-marks';
import { castOptions } from './dnd-vtt-cast-options';
import { castBadges, describeToken } from './dnd-vtt.system';

type Data = DndVttModels.Vtt.DndTokenData;
type Area = DndVttModels.Areas.VttAreaSchema;

const token = (id: string, disposition: DndVttModels.Vtt.DndDisposition, x: number, y: number): VttToken<Data> => ({
  id,
  sceneId: 's1',
  name: id,
  imageUrl: null,
  cell: { x, y },
  sizeCells: 1,
  layer: 'tokens',
  canMove: false,
  data: {
    kind: 'marker',
    characterId: null,
    controllerCharacterId: null,
    number: null,
    disposition,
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

const spellArea = (cells: Area['cells'], fields: Partial<Area> = {}): Area => ({
  id: 'a1',
  scene_id: 's1',
  kind: 'spell',
  name: 'Fireball',
  description: null,
  active: true,
  shown: true,
  difficult: false,
  cells,
  spell_name: 'Fireball',
  ...fields,
});

const vtt = (areas: object[]) => ({ range: {}, duration: {}, modes: [{ areas: { options: areas } }] });

describe('castOptions', () => {
  it('reads every area option, its size, origin and whom it leaves out', () => {
    const options = castOptions(
      vtt([
        {
          shape: 'emanation',
          size: { radius: { feet: 15 } },
          origin: 'self',
          anchored_to: 'caster',
          excludes: ['caster', 'chosen_creatures'],
        },
      ]),
    );
    expect(options).toEqual([
      expect.objectContaining({
        shape: 'emanation',
        sizeFeet: 15,
        origin: 'self',
        follows: true,
        excludes: ['caster', 'chosen_creatures'],
        drawable: true,
        label: '15-ft emanation',
      }),
    ]);
  });

  it('marks a ring wall as not drawn yet, and an "up to" size as resizable', () => {
    const options = castOptions(
      vtt([
        { shape: 'wall', size: { length: { feet: 60, up_to: true }, thickness: { feet: 1 } } },
        { shape: 'wall', size: { diameter: { feet: 20, up_to: true }, ring: true } },
      ]),
    );
    expect(options.map((o) => [o.label, o.resizable, o.drawable, o.widthFeet])).toEqual([
      ['up to 60-ft wall', true, true, 1],
      ['up to 20-ft ring', true, false, null],
    ]);
  });

  it('skips options with no size, and a spell with no areas', () => {
    expect(castOptions(vtt([{ shape: 'sphere', size: {} }]))).toEqual([]);
    expect(castOptions({ range: {}, duration: {}, modes: [{}] })).toEqual([]);
  });
});

describe('castGhost', () => {
  const scene = { widthCells: 20, heightCells: 20, gridDistance: 5 };
  const rules = { origin: 'corner' as const, cover: 'center' as const, moves: Math.max };
  const [sphere] = castOptions(vtt([{ shape: 'sphere', size: { radius: { feet: 10 } } }]));
  const [emanation] = castOptions(
    vtt([{ shape: 'emanation', size: { radius: { feet: 5 } }, origin: 'self', anchored_to: 'caster' }]),
  );

  it('puts a point sphere on the grid corner nearest the pointer', () => {
    const ghost = castGhost(sphere, 10, { x: 5.2, y: 5.4 }, null, { origin: null, angle: 0 }, scene, rules);
    expect([ghost.origin, ghost.cells.length]).toEqual([{ x: 5, y: 5 }, 12]);
  });

  it('puts an emanation around its caster, reaching past its space', () => {
    const ghost = castGhost(
      emanation,
      5,
      { x: 0, y: 0 },
      { x: 5, y: 5, sizeCells: 1 },
      { origin: null, angle: 0 },
      scene,
      rules,
    );
    expect(ghost.origin).toEqual({ x: 5.5, y: 5.5 });
    // its own square and the eight around it
    expect(ghost.cells.length).toBe(9);
  });

  it('points a line along its aim from where it starts, as long as its size', () => {
    const [line] = castOptions(vtt([{ shape: 'line', size: { length: { feet: 20 }, width: { feet: 5 } } }]));
    const ghost = castGhost(
      line,
      20,
      { x: 9, y: 9 },
      null,
      { origin: { x: 2, y: 2 }, angle: Math.PI / 2 },
      scene,
      rules,
    );
    expect(ghost.origin).toEqual({ x: 2, y: 2 });
    expect(ghost.toward?.x).toBeCloseTo(2);
    expect(ghost.toward?.y).toBeCloseTo(6);
    expect(bearingOf(Math.PI / 2)).toBe('south');
    expect(bearingOf(-Math.PI / 4)).toBe('north-east');
    expect(bearingOf(Math.PI / 12)).toBe('105°');
  });

  it("measures range from the caster's space, diagonals as straight", () => {
    expect(distanceFeet({ x: 0, y: 0, sizeCells: 1 }, { x: 4, y: 3 }, 5)).toBe(15);
  });
});

describe('cast marks', () => {
  const goblin = token('goblin', 'hostile', 2, 2);
  const kira = token('kira', 'party', 3, 2);
  const cat = token('cat', 'neutral', 4, 2);
  const tokens = new Map([goblin, kira, cat].map((t) => [t.id, t]));

  it('marks sides as the caster sees them', () => {
    expect([castSide(goblin, kira), castSide(goblin, goblin), castSide(goblin, cat), castSide(null, kira)]).toEqual([
      'enemy',
      'ally',
      'neutral',
      'neutral',
    ]);
    expect(castSide(cat, goblin)).toBe('enemy');
  });

  it('marks every token in the area, and leaves out what the spell excludes', () => {
    const fireball = spellArea([[2, 2, 4]], { caster_token_id: 'goblin' });
    expect(castMarks(tokens, [fireball]).get('goblin')?.[0].side).toBe('ally');
    const guardians = spellArea([[2, 2, 4]], {
      caster_token_id: 'goblin',
      shape: {
        kind: 'emanation',
        option: 0,
        origin: [2.5, 2.5],
        size_feet: 5,
        excludes: ['caster', 'chosen_creatures'],
      },
    });
    const marks = castMarks(tokens, [guardians]);
    expect([marks.has('goblin'), marks.get('kira')?.[0].side, marks.get('cat')?.[0].side]).toEqual([
      false,
      'enemy',
      'neutral',
    ]);
  });

  it('keeps unmarked tokens as they were, and an area that is off marks nothing', () => {
    const marked = withCastMarks(tokens, [spellArea([[2, 3, 3]], { caster_token_id: 'goblin' })]);
    expect(marked.get('goblin')).toBe(goblin);
    expect(marked.get('kira')?.data.casts).toEqual([{ areaId: 'a1', area: 'Fireball (goblin)', side: 'enemy' }]);
    expect(withCastMarks(tokens, [spellArea([[2, 3, 3]], { active: false })])).toBe(tokens);
  });

  it('shows a tile per side, enemy first, and says them', () => {
    const casts: DndVttModels.Casts.DndCastMark[] = [
      { areaId: 'a1', area: 'Web', side: 'ally' },
      { areaId: 'a2', area: 'Fireball', side: 'enemy' },
    ];
    expect(castBadges(casts).map((b) => [b.icon, b.tone])).toEqual([
      ['my_location', 'bad'],
      ['shield', 'ok'],
    ]);
    expect(describeToken({ ...kira, data: { ...kira.data, casts } })).toBe('party, in Web, ally, in Fireball, enemy');
  });
});

describe('ownSpellArea', () => {
  const { ownSpellArea } = DndVttModels.Areas;
  const mine = new Set(['ezmerelda']);

  it("is a player's when a character they play cast it, or they drew it with no caster", () => {
    expect(ownSpellArea(spellArea([[0, 0, 0]], { caster_character_id: 'ezmerelda' }), mine, 'u2')).toBe(true);
    expect(ownSpellArea(spellArea([[0, 0, 0]], { created_by: 'u2' }), mine, 'u2')).toBe(true);
  });

  it("isn't theirs when someone else's caster cast it, a monster did, or someone else drew it", () => {
    expect(ownSpellArea(spellArea([[0, 0, 0]], { caster_character_id: 'ismark' }), mine, 'u2')).toBe(false);
    expect(ownSpellArea(spellArea([[0, 0, 0]], { caster_token_id: 'goblin', created_by: 'u2' }), mine, 'u2')).toBe(
      false,
    );
    expect(ownSpellArea(spellArea([[0, 0, 0]], { created_by: 'u1' }), mine, 'u2')).toBe(false);
  });
});
