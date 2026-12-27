import { HttpErrorResponse } from '@angular/common/http';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

const { DND_TABLE_SETTINGS_DEFAULT } = DndVttModels.Vtt;
import { DND_VTT_SYSTEM, dndPassage, dndPassageNote, healthBadges } from './dnd-vtt.system';
import { toEvent, toLoad, tokenLabel, toToken, toVttError } from './dnd-vtt.mapping';

const scene: DndVttModels.Vtt.VttSceneSchema = {
  id: 's1',
  campaign_id: 'c1',
  parent_id: null,
  sort_order: 0,
  name: 'Blood on the Vine',
  background_sources: [
    { url: 'https://example.test/tavern.webp', type: 'image/webp' },
    { url: 'https://example.test/tavern.png' },
  ],
  grid_type: 'square',
  width_cells: 20,
  height_cells: 15,
  cell_px: 70.5,
  grid_offset_x: 3,
  grid_offset_y: 4,
  grid_distance: 5,
  grid_units: 'ft',
  settings: { token_reveal: 'numbers', grid_color: '#000000', grid_opacity: 0.25 },
  start_saved_at: null,
  created_at: '',
  updated_at: '',
};

const token: DndVttModels.Vtt.VttTokenSchema = {
  id: 't1',
  scene_id: 's1',
  kind: 'marker',
  character_id: null,
  controller_character_id: null,
  name: '',
  number: 3,
  disposition: 'hostile',
  image_url: null,
  x: 4,
  y: 5,
  size_cells: 2,
  layer: 'dm',
  can_move: false,
};

describe('mapping go_dnd to the core', () => {
  it('labels tokens with their number', () => {
    expect(tokenLabel({ name: 'Goblin', number: 3 })).toBe('Goblin #3');
    expect(tokenLabel({ name: '', number: 3 })).toBe('#3');
    expect(tokenLabel({ name: 'Ismark', number: null })).toBe('Ismark');
  });

  it('maps a token, the DM layer as the core gm layer, D&D fields in data', () => {
    expect(toToken(token)).toMatchObject({
      name: '#3',
      cell: { x: 4, y: 5 },
      sizeCells: 2,
      layer: 'gm',
      data: { kind: 'marker', number: 3, disposition: 'hostile', playerName: null },
    });
  });

  it("maps a curtained player's state: no scene, their characters, and the DMs' curtain", () => {
    const settings = {
      arrival: 'auto',
      summons: 'players',
      summons_per_character: 3,
      marker_health: 'cue',
      spell_areas: 'dms',
      cast_without_slot: 'players',
      revive: 'dms',
    } as const;
    const behind = toLoad({
      user_id: 'u2',
      role: 'player',
      seq: 9,
      scene: null,
      tokens: [],
      settings,
      curtained: true,
      character_ids: ['c1'],
    });
    expect(behind).toMatchObject({ scene: null, system: { curtained: true, characterIds: ['c1'], curtain: null } });
    const dm = toLoad({
      user_id: 'u1',
      role: 'dm',
      seq: 9,
      scene,
      tokens: [],
      settings,
      curtain: { down: true, lifted_user_ids: ['u2'] },
    });
    expect(dm.system).toMatchObject({
      curtained: false,
      characterIds: [],
      curtain: { down: true, lifted_user_ids: ['u2'] },
    });
  });

  it('maps the state, dm as gm', () => {
    const load = toLoad({
      user_id: 'u1',
      role: 'dm',
      seq: 9,
      active_scene_id: 's1',
      scene,
      tokens: [token],
      members: [{ user_id: 'u2', scene_id: 's2' }],
      measures: [{ user_id: 'u2', name: 'Mira', measure: { kind: 'ruler', from: { x: 1, y: 1 }, to: { x: 4, y: 5 } } }],
      settings: {
        arrival: 'auto',
        summons: 'players',
        summons_per_character: 3,
        marker_health: 'cue',
        spell_areas: 'dms',
        cast_without_slot: 'players',
        revive: 'dms',
      },
    });
    expect(load).toMatchObject({
      userId: 'u1',
      role: 'gm',
      seq: 9,
      activeSceneId: 's1',
      memberScenes: [{ userId: 'u2', sceneId: 's2' }],
      system: {
        settings: {
          arrival: 'auto',
          summons: 'players',
          summons_per_character: 3,
          marker_health: 'cue',
          spell_areas: 'dms',
          cast_without_slot: 'players',
          revive: 'dms',
        },
        encounter: null,
        measures: [
          { user_id: 'u2', name: 'Mira', measure: { kind: 'ruler', from: { x: 1, y: 1 }, to: { x: 4, y: 5 } } },
        ],
      },
    });
    expect(load.scene).toMatchObject({
      background: [
        { url: 'https://example.test/tavern.webp', type: 'image/webp' },
        { url: 'https://example.test/tavern.png', type: null },
      ],
      cellPx: 70.5,
      gridOffset: { x: 3, y: 4 },
      gridColor: '#000000',
    });
    expect(
      toLoad({ user_id: 'u2', role: 'player', seq: 0, scene: null, tokens: [], settings: DND_TABLE_SETTINGS_DEFAULT }),
    ).toMatchObject({
      role: 'player',
      activeSceneId: null,
      scene: null,
    });
  });

  it('maps the events the core acts on', () => {
    const base = { seq: 12, scene_id: 's1', actor_id: 'u1' };
    expect(toEvent('token.moved', { ...base, type: 'token.moved', payload: { token_id: 't1', x: 6, y: 7 } })).toEqual({
      seq: 12,
      sceneId: 's1',
      actorId: 'u1',
      type: 'token.moved',
      tokenId: 't1',
      cell: { x: 6, y: 7 },
    });
    expect(
      toEvent('token.can_move', {
        ...base,
        type: 'token.can_move',
        payload: { tokens: [{ token_id: 't1', can_move: true }] },
      }),
    ).toMatchObject({ changes: [{ tokenId: 't1', canMove: true }] });
    expect(toEvent('scene.activated', { ...base, type: 'scene.activated', payload: { scene_id: 's2' } })).toMatchObject(
      {
        activeSceneId: 's2',
      },
    );
    expect(toEvent('scene.reset', { ...base, type: 'scene.reset', payload: {} })).toEqual({
      seq: 12,
      sceneId: 's1',
      actorId: 'u1',
      type: 'scene.reset',
    });
    expect(
      toEvent('scene.start_saved', {
        ...base,
        type: 'scene.start_saved',
        payload: { start_saved_at: '2026-12-02T20:00:00Z', tokens: 6 },
      }),
    ).toMatchObject({ type: 'system', name: 'scene.start_saved' });
  });

  it('gives pings and reloads no seq, and a ping its pinger', () => {
    expect(
      toEvent('ping', {
        seq: 0,
        scene_id: 's1',
        actor_id: null,
        type: 'ping',
        payload: { x: 1.5, y: 2, user_id: 'u3' },
      }),
    ).toMatchObject({ seq: null, actorId: 'u3', at: { x: 1.5, y: 2 } });
    expect(toEvent('reload', { type: 'reload', payload: { reason: 'missed events' } })).toMatchObject({
      seq: null,
      type: 'reload',
      reason: 'missed events',
    });
  });

  it("passes what the core doesn't act on through as D&D's own", () => {
    expect(toEvent('member.left', { seq: 20, type: 'member.left', payload: { user_id: 'u2' } })).toMatchObject({
      seq: 20,
      type: 'system',
      name: 'member.left',
      payload: { user_id: 'u2' },
    });
  });

  it('reads the API error body', () => {
    const error = new HttpErrorResponse({
      status: 403,
      error: { detail: "You can't move that token", code: 'FORBIDDEN' },
    });
    expect(toVttError(error)).toEqual({ status: 403, message: "You can't move that token" });
    expect(toVttError(new HttpErrorResponse({ status: 0, statusText: 'Unknown Error' })).status).toBe(0);
  });
});

describe('D&D rules', () => {
  const state = { user_id: 'u1', role: 'dm' as const, seq: 0, scene, tokens: [], settings: DND_TABLE_SETTINGS_DEFAULT };
  const core = toLoad(state).scene;

  it('counts every square as 5 ft, diagonals too', () => {
    if (!core) throw new Error('no scene');
    const route = { kind: 'steps' as const, cells: [], straight: 4, diagonal: 2 };
    expect(DND_VTT_SYSTEM.label(DND_VTT_SYSTEM.distance(route, core), core)).toBe('30 ft');
  });

  it('measures a gridless line in the scene units', () => {
    if (!core) throw new Error('no scene');
    const overland = { ...core, gridDistance: 1, gridUnits: 'mi' };
    const route = { kind: 'line' as const, waypoints: [], length: 2.25 };
    expect(DND_VTT_SYSTEM.label(DND_VTT_SYSTEM.distance(route, overland), overland)).toBe('2.25 mi');
  });

  const effect = (name: string, polarity: 'good' | 'bad' | 'neutral', extra = {}) => ({
    id: name,
    name,
    kind: 'spell' as const,
    polarity,
    visibility: 'all' as const,
    added_by: 'u1',
    added_at: '',
    ...extra,
  });

  it('rings a token by disposition', () => {
    expect(DND_VTT_SYSTEM.look(toToken(token)).ring).toBe('bad');
    expect(DND_VTT_SYSTEM.look(toToken({ ...token, disposition: 'party' })).ring).toBe('primary');
  });

  it('lets a path cross allies and neutral creatures, and go round enemies unless the rules let it through', () => {
    // Medium, the size rules counting from there (the fixture's token is Large)
    const goblin = { ...toToken(token), sizeCells: 1 };
    const hero = { ...toToken({ ...token, id: 'hero', disposition: 'party' }), sizeCells: 1 };
    const ally = toToken({ ...token, id: 'ally', disposition: 'friendly' });
    const bystander = toToken({ ...token, id: 'bystander', disposition: 'neutral' });
    expect(dndPassage(hero, goblin)).toBe('blocked');
    expect(dndPassage(goblin, hero)).toBe('blocked');
    expect(dndPassage(hero, ally)).toBe('through');
    expect(dndPassage(hero, bystander)).toBe('through');
    // from an empty square, as the party
    expect(dndPassage(null, goblin)).toBe('blocked');
    expect(dndPassage(null, ally)).toBe('through');
    const stunned = {
      cue: 'healthy' as const,
      exhaustion: 0,
      effects: [effect('Stunned', 'bad', { kind: 'condition', condition: 'stunned' })],
    };
    expect(dndPassage(hero, { ...goblin, data: { ...goblin.data, health: stunned } })).toBe('through');
    expect(
      dndPassage(hero, { ...goblin, data: { ...goblin.data, health: { ...stunned, effects: [], cue: 'down' } } }),
    ).toBe('through');
    // Tiny, or two sizes apart (Medium and Huge); one apart (Large) still blocks
    expect(dndPassage(hero, { ...goblin, sizeCells: 0.5 })).toBe('through');
    expect(dndPassage(hero, { ...goblin, sizeCells: 3 })).toBe('through');
    expect(dndPassage(hero, { ...goblin, sizeCells: 2 })).toBe('blocked');
  });

  it('says why a path may pass an enemy, and nothing for an ally or one it may not pass', () => {
    const goblin = { ...toToken(token), sizeCells: 1 };
    const hero = { ...toToken({ ...token, id: 'hero', disposition: 'party' }), sizeCells: 1 };
    const ally = { ...toToken({ ...token, id: 'ally', disposition: 'friendly' }), sizeCells: 1 };
    expect(dndPassageNote(hero, { ...goblin, sizeCells: 3 })).toBe('two sizes bigger');
    // a Gargantuan hero past a Medium goblin
    expect(dndPassageNote({ ...hero, sizeCells: 4 }, goblin)).toBe('three sizes smaller');
    expect(dndPassageNote(hero, { ...goblin, sizeCells: 0.5 })).toBe('Tiny');
    const down = { cue: 'down' as const, exhaustion: 0, effects: [] };
    expect(dndPassageNote(hero, { ...goblin, data: { ...goblin.data, health: down } })).toBe('down');
    expect(dndPassageNote(hero, ally)).toBeNull();
    expect(dndPassageNote(hero, goblin)).toBeNull();
  });

  it('shows hit points as a bar: numbers when the viewer has them, the cue, or a locked bar', () => {
    const base = { effects: [], exhaustion: 0 };
    expect(healthBadges({ ...base, hp_current: 5, hp_max: 20, hp_temp: 0, cue: 'bloodied' })).toEqual([
      { kind: 'bar', value: 5, max: 20, tone: 'warn', group: 'hp' },
    ]);
    expect(healthBadges({ ...base, cue: 'down' })).toEqual([
      { kind: 'bar', value: 0, max: 1, tone: 'bad', group: 'hp' },
      { kind: 'icon', icon: 'dangerous', value: '', tone: 'bad', group: 'hp' },
    ]);
    expect(healthBadges({ ...base, cue: 'hidden' })).toEqual([
      { kind: 'bar', value: 1, max: 1, tone: 'neutral', icon: 'lock', group: 'hp' },
    ]);
    expect(healthBadges({ ...base, cue: '' })).toEqual([]);
    expect(healthBadges(null)).toEqual([]);
  });

  it('shows temporary hit points as a second bar, and AC on a shield at the corner', () => {
    const full = { hp_current: 20, hp_max: 20, hp_temp: 5, armor_class: 16, cue: 'healthy' as const };
    expect(healthBadges({ ...full, effects: [], exhaustion: 0 })).toEqual([
      { kind: 'bar', value: 20, max: 20, tone: 'ok', group: 'hp' },
      { kind: 'bar', value: 5, max: 20, tone: 'info', group: 'hp' },
      { kind: 'icon', icon: 'shield', value: 16, slot: 'corner', tone: 'primary', group: 'ac' },
    ]);
  });

  it('shows key effects first, then bad, good, neutral, four of them, and +n per polarity for the rest', () => {
    const effects = [
      effect('Bless', 'good'),
      effect('Prone', 'bad', { kind: 'condition', condition: 'prone' }),
      effect('Hex', 'bad'),
      effect('Faerie Fire', 'bad', { key: true }),
      effect('Mage Armor', 'good'),
      effect('Light', 'neutral'),
      effect('Bane', 'bad'),
    ];
    const tiles = healthBadges({ cue: '', effects, exhaustion: 2, concentrating_on: 'Bless' });
    expect(tiles.map((b) => b.icon ?? `${b.value}:${b.tone}`)).toEqual([
      'self_improvement',
      'FF:bad',
      'airline_seat_flat',
      'He:bad',
      'Ba:bad',
      '+2:ok',
      '+1:neutral',
      'battery_alert',
    ]);
    expect(DndVttModels.Vtt.effectLabel('Faerie Fire')).toBe('FF');
    expect(DndVttModels.Vtt.effectLabel('bless')).toBe('Bl');
  });
});
