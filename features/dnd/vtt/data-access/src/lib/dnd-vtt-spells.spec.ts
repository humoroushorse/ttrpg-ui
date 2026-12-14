import { HttpErrorResponse } from '@angular/common/http';
import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { toVttError } from './dnd-vtt.mapping';
import { characterName } from './dnd-vtt-spells.store';

const row = (extra: Partial<DndVttModels.Spells.DndCatalogSpellRow> = {}): DndVttModels.Spells.DndCatalogSpellRow => ({
  id: 'sp1',
  name: 'Spirit Guardians',
  slug: 'spirit-guardians',
  source: { slug: 'phb-2024' },
  level: 3,
  activation_cost: 'action',
  activation_amount: 1,
  is_ritual: false,
  duration_kind: 'timed',
  duration_amount: 10,
  duration_unit: 'minute',
  sustain: 'concentration',
  area_shapes: ['emanation'],
  has_summon: false,
  ...extra,
});

describe('casting at the table', () => {
  it('reads a catalog spell as a list entry: what it takes, its concentration and duration', () => {
    expect(DndVttModels.Spells.spellEntryOf(row())).toMatchObject({
      key: 'spell:sp1',
      uses: 'action',
      concentration: true,
      duration: { amount: 10, unit: 'minutes' },
      area_shapes: ['emanation'],
      yours: false,
      favorite: false,
    });
    const identify = DndVttModels.Spells.spellEntryOf(
      row({
        activation_cost: 'minute',
        is_ritual: true,
        sustain: null,
        area_shapes: null,
        duration_kind: 'instantaneous',
      }),
    );
    expect(identify).toMatchObject({ uses: 'longer', casting_unit: 'minute', casting_amount: 1, ritual: true });
    expect(identify.area_shapes).toEqual([]);
    expect(DndVttModels.Spells.spellEntryOf(row({ activation_cost: 'bonus_action' })).uses).toBe('bonus_action');
  });

  it('counts a spell down in its fight, else shows what it kept from the last', () => {
    const fight: DndVttModels.Vtt.VttEncounterSchema = {
      id: 'e1',
      scene_id: 's1',
      round: 3,
      turn_combatant_id: 'b',
      turn_seq: 1,
      combatants: [
        { id: 'a', token_id: 'ta', initiative: 15, rolled: true, reaction_used: false, hidden: false, can_act: true },
        { id: 'b', token_id: 'tb', initiative: 10, rolled: true, reaction_used: false, hidden: false, can_act: true },
      ],
    };
    const spell: DndVttModels.Spells.VttActiveSpellSchema = {
      id: 'as1',
      character_id: 'c1',
      spell_id: 'sp1',
      spell_name: 'Bless',
      level: 1,
      slot: 'slot',
      concentration: true,
      placement: 'none',
      area_ids: [],
      cast_at: '2026-12-12T00:00:00Z',
    };
    const counting = { ...spell, deadline: { encounter_id: 'e1', round: 13, combatant_id: 'b', at: 'start' as const } };
    expect(DndVttModels.Spells.spellRoundsLeft(counting, fight)).toBe(10);
    expect(DndVttModels.Spells.spellRoundsLeft({ ...spell, rounds_left: 6 }, null)).toBe(6);
    expect(DndVttModels.Spells.spellRoundsLeft(spell, fight)).toBeNull();
  });

  it('says spell levels as people do', () => {
    expect([1, 2, 3, 4, 9].map(DndVttModels.Spells.ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '9th']);
  });

  it("keeps a move past its speed as the table's own reason, and only that one", () => {
    const pastSpeed = new HttpErrorResponse({
      status: 409,
      error: { detail: 'It has 5 ft left', code: 'PAST_SPEED' },
    });
    expect(toVttError(pastSpeed)).toEqual({ status: 409, message: 'It has 5 ft left', code: 'PAST_SPEED' });
    const other = new HttpErrorResponse({ status: 409, error: { detail: 'Taken', code: 'CONFLICT' } });
    expect(toVttError(other)).toEqual({ status: 409, message: 'Taken' });
  });

  it("names a character by its token on the scene, else as 'A character'", () => {
    const kira = {
      id: 't1',
      name: 'Kira',
      data: { characterId: 'c1' },
    } as unknown as VttToken<DndVttModels.Vtt.DndTokenData>;
    const tokens = new Map([['t1', kira]]);
    expect(characterName(tokens, 'c1')).toBe('Kira');
    expect(characterName(tokens, 'c2')).toBe('A character');
  });
});
