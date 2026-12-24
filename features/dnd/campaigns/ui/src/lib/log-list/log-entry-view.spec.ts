import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { logEntryViews } from './log-entry-view';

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
    expect(attackView.damage?.rolled).toEqual({ id: 'd1', total: 11 });
    expect(damageView.kindLabel).toBe('Damage');
    expect(damageView.damage).toBeNull();
  });

  it("keeps the link when the damage entry isn't loaded", () => {
    expect(views([attack('a1', 12, { damage_entry_id: 'gone' })], ROLLER)[0].damage?.rolled).toEqual({
      id: 'gone',
      total: null,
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
