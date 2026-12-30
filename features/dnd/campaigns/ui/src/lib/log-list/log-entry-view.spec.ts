import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { damageByType, logEntryViews } from './log-entry-view';

type Entry = DndCampaignModels.Log.CampaignLogEntry;

const ROLLER = 'user-roller';

function rollEntry(id: string, payload: Entry['payload'], userId = ROLLER): Entry {
  return {
    id,
    campaign_id: 'c1',
    kind: 'rolls',
    encounter_id: null,
    audience: 'all',
    recipients: [],
    character_id: 'char-1',
    user_id: userId,
    speaker: 'Aria',
    body: 'rolled',
    payload,
    edited_at: null,
    created_at: '2026-12-24T10:00:00.000000Z',
  };
}

const attack = (id: string, d20: number, extra: Partial<Entry['payload']> = {}): Entry =>
  rollEntry(id, {
    source: 'sheet',
    kind: 'attack',
    purpose: 'Longsword attack',
    terms: [
      { sign: 1, count: 1, sides: 20, rolls: [d20] },
      { sign: 1, value: 5, label: 'Str modifier' },
    ],
    total: d20 + 5,
    sheet: { character_id: 'char-1', attack: 'Longsword' },
    damage: { attack: 'Longsword', versatile: true },
    ...extra,
  });

const views = (entries: Entry[], viewerId: string | null, dm = false) =>
  logEntryViews(entries, { deleted: [], viewerId, members: [], dm, replies: true, dayOf: (iso) => iso.slice(0, 10) });

describe('logEntryViews: an attack card', () => {
  it('offers damage to whoever rolled it, by character and attack, with its grip', () => {
    const [view] = views([attack('a1', 12)], ROLLER);
    expect(view.kindLabel).toBe('Attack');
    expect(view.damage).toEqual({
      attack: 'Longsword',
      versatile: true,
      types: [],
      critical: false,
      mayRoll: true,
      rolled: null,
      key: 'char-1:Longsword',
    });
  });

  it('calls a natural 20 critical', () => {
    expect(views([attack('a1', 20)], ROLLER)[0].damage?.critical).toBe(true);
  });

  it("is a DM's to roll, and no other player's", () => {
    expect(views([attack('a1', 12)], 'someone-else')[0].damage?.mayRoll).toBe(false);
    expect(views([attack('a1', 12)], 'a-dm', true)[0].damage?.mayRoll).toBe(true);
  });

  it('says what the damage came to once rolled, from the entry the list has', () => {
    const damage = rollEntry('d1', { source: 'sheet', kind: 'damage', total: 11, parent_entry_id: 'a1', terms: [] });
    const [attackView, damageView] = views([attack('a1', 12, { damage_entry_id: 'd1' }), damage], ROLLER);
    expect(attackView.damage?.rolled).toEqual({ id: 'd1', total: 11, types: '' });
    expect(damageView.kindLabel).toBe('Damage');
    expect(damageView.damage).toBeNull();
  });

  it("keeps the link when the damage entry isn't loaded", () => {
    expect(views([attack('a1', 12, { damage_entry_id: 'gone' })], ROLLER)[0].damage?.rolled).toEqual({
      id: 'gone',
      total: null,
      types: '',
    });
  });

  it('has no damage offer on other rolls', () => {
    const manual = rollEntry('m1', {
      source: 'dice',
      purpose: '',
      terms: [{ sign: 1, count: 1, sides: 20, rolls: [3] }],
    });
    const [view] = views([manual], ROLLER);
    expect(view.damage).toBeNull();
    expect(view.kindLabel).toBe('');
  });
});

describe('logEntryViews: a roll made with real dice', () => {
  const entered = (extra: Partial<Entry['payload']> = {}): Entry =>
    rollEntry('e1', {
      source: 'sheet',
      kind: 'attack',
      purpose: 'Longsword attack',
      origin: 'entered',
      terms: [
        { sign: 1, count: 1, sides: 20 },
        { sign: 1, value: 5, label: 'Str modifier' },
      ],
      total: 17,
      expected: { min: 6, max: 25, average: 15.5 },
      sheet: { character_id: 'char-1', attack: 'Longsword' },
      damage: { attack: 'Longsword' },
      ...extra,
    });

  it('shows the total told, with its range only for a DM', () => {
    const [player] = views([entered()], ROLLER);
    expect(player.entered).toEqual({ outcome: null, range: [], note: '' });
    expect(player.total).toBe(17);
    expect(player.terms[0]).toMatchObject({ dice: [], detail: '1d20' });
    const [dm] = views([entered()], 'a-dm', true);
    expect(dm.entered?.range).toEqual(['1d20 + 5: 6 to 25, average 15.5']);
  });

  it('takes a natural 20 as told, so the damage is a critical hit', () => {
    const [view] = views([entered({ natural: 20, total: 25 })], ROLLER);
    expect(view.natural).toBe('crit');
    expect(view.damage?.critical).toBe(true);
  });

  it("gives a DM a damage roll's critical range and note", () => {
    const damage = rollEntry('d1', {
      source: 'sheet',
      kind: 'damage',
      origin: 'entered',
      terms: [
        { sign: 1, count: 1, sides: 8 },
        { sign: 1, value: 3 },
      ],
      total: 15,
      expected: { min: 4, max: 11, average: 7.5 },
      expected_critical: { min: 5, max: 19, average: 12 },
      note: 'Above 11, the most 1d8 + 3 rolls without a critical hit; a critical hit rolls up to 19',
    });
    const [view] = views([damage], 'a-dm', true);
    expect(view.entered?.range).toEqual(['1d8 + 3: 4 to 11, average 7.5', 'On a critical hit: 5 to 19, average 12']);
    expect(view.entered?.note).toContain('Above 11');
    expect(views([damage], ROLLER)[0].entered?.note).toBe('');
  });

  it('shows a save told as passed with no total', () => {
    const save = rollEntry('s1', {
      source: 'sheet',
      kind: 'save',
      origin: 'entered',
      outcome: 'passed',
      terms: [{ sign: 1, count: 1, sides: 20 }],
      total: 0,
    });
    const [view] = views([save], ROLLER);
    expect(view.entered?.outcome).toBe('Passed');
    expect(view.total).toBeNull();
  });
});

describe('damageByType', () => {
  it('adds up each type in the order they come', () => {
    const text = damageByType([
      { sign: 1, count: 1, sides: 8, rolls: [6], damage_type: 'slashing' },
      { sign: 1, value: 3, damage_type: 'slashing' },
      { sign: 1, count: 1, sides: 6, rolls: [4], damage_type: 'radiant' },
    ]);
    expect(text).toBe('9 slashing, 4 radiant');
  });

  it('keeps a type at 0 or more, and calls a part with none untyped', () => {
    const text = damageByType([
      { sign: 1, count: 1, sides: 6, rolls: [1], damage_type: 'bludgeoning' },
      { sign: -1, value: 2, damage_type: 'bludgeoning' },
      { sign: 1, count: 1, sides: 4, rolls: [2], label: 'Bonus' },
    ]);
    expect(text).toBe('0 bludgeoning, 2 untyped');
  });

  it('is empty for rolls from before types and for dice told', () => {
    expect(damageByType([{ sign: 1, count: 1, sides: 8, rolls: [6] }])).toBe('');
    expect(damageByType([{ sign: 1, count: 1, sides: 8, damage_type: 'slashing' }])).toBe('');
  });
});

describe('logEntryViews: who it was', () => {
  it("names the viewer's character after You, and someone else's by its name", () => {
    const entry = rollEntry('r1', { source: 'dice', terms: [{ sign: 1, value: 3 }], total: 3 });
    expect(views([entry], ROLLER)[0].speaker).toBe('You (Aria)');
    expect(views([entry], 'someone-else')[0].speaker).toBe('Aria');
    expect(views([{ ...entry, character_id: null, speaker: 'roller' }], ROLLER)[0].speaker).toBe('You');
  });
});

describe('logEntryViews: dice added after the roll', () => {
  const check = (extra: Partial<Entry['payload']> = {}): Entry =>
    rollEntry('c1', {
      source: 'sheet',
      kind: 'check',
      purpose: 'Wisdom check',
      terms: [{ sign: 1, count: 1, sides: 20, rolls: [9] }],
      total: 9,
      sheet: { character_id: 'char-1', ability: 'wis' },
      optional: [{ key: 'effect:e1', label: 'Bardic Inspiration', die: '1d6', once: true }],
      ...extra,
    });
  it('offers the unused die to whoever rolled it and to DMs', () => {
    expect(views([check()], ROLLER)[0].offered).toEqual([{ key: 'effect:e1', label: 'Add Bardic Inspiration (1d6)' }]);
    expect(views([check()], 'someone-else', true)[0].offered).toHaveLength(1);
    expect(views([check()], 'someone-else')[0].offered).toEqual([]);
  });
  it("stops once an attack's damage is rolled", () => {
    expect(views([check({ kind: 'attack', damage_entry_id: 'd1' })], ROLLER)[0].offered).toEqual([]);
  });
  it('says what was added', () => {
    const view = views([check({ optional: [], added: ['Bardic Inspiration'] })], ROLLER)[0];
    expect(view.offered).toEqual([]);
    expect(view.added).toBe('Bardic Inspiration');
  });
});
