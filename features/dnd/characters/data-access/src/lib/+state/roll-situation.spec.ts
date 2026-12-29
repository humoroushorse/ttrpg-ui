import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndCharacterPlayApiService } from '../services/character-play-api.service';
import { DndOfflineCopies } from '../offline/offline-copies.service';
import { DndRollChoices } from './roll-choices';
import { DndRollSituation } from './roll-situation';

type Situation = DndCharacterModels.Situation.RollSituation;

const BLESSED = { bonuses: [{ key: 'effect:bless' }], modes: [{ key: 'condition:poisoned' }] } as unknown as Situation;

function setUp() {
  const api = {
    situation: vi.fn(() => of(BLESSED)),
    command: vi.fn(() => of({})),
    switchAlwaysOn: vi.fn(() => of({})),
  };
  const notifications = { open: vi.fn(() => of(undefined)) };
  TestBed.configureTestingModule({
    providers: [
      DndRollSituation,
      DndRollChoices,
      { provide: DndCharacterPlayApiService, useValue: api },
      { provide: DndOfflineCopies, useValue: { withCopy: (_id: string, _part: string, source: unknown) => source } },
      { provide: SharedNotificationService, useValue: notifications },
      { provide: SharedLocalStorageService, useValue: { getPersistent: () => null, setPersistent: () => undefined } },
    ],
  });
  const situation = TestBed.inject(DndRollSituation);
  const characterId = signal<string | null>('aria');
  const wanted = signal(false);
  situation.follow(characterId, wanted);
  return { situation, api, notifications, characterId, wanted };
}

describe('DndRollSituation', () => {
  it('reads only while something shows it, and again on reread', async () => {
    const { situation, api, wanted } = setUp();
    TestBed.tick();
    expect(api.situation).not.toHaveBeenCalled();
    wanted.set(true);
    await vi.waitFor(() => expect(situation.count()).toBe(2));
    situation.reread();
    await vi.waitFor(() => expect(api.situation).toHaveBeenCalledTimes(2));
  });

  it('keeps Use and Skip per character, for the one it follows', () => {
    const { situation, characterId } = setUp();
    situation.toggleUse('effect:bless');
    situation.toggleSkip('condition:poisoned');
    expect([...situation.shownChoices().use]).toEqual(['effect:bless']);
    characterId.set('bryn');
    expect(situation.shownChoices().use.size).toBe(0);
  });

  it("ends an effect as the character's command, then reads again", async () => {
    const { situation, api, wanted } = setUp();
    wanted.set(true);
    await vi.waitFor(() => expect(api.situation).toHaveBeenCalledTimes(1));
    const done = vi.fn();
    situation.end('bless-1').subscribe(done);
    expect(api.command).toHaveBeenCalledWith(
      'aria',
      expect.objectContaining({ type: 'effect.remove', effect_id: 'bless-1' }),
    );
    expect(done).toHaveBeenCalled();
    await vi.waitFor(() => expect(api.situation).toHaveBeenCalledTimes(2));
  });

  it("says what went wrong with a switch, and doesn't call it done", () => {
    const { situation, api, notifications } = setUp();
    api.switchAlwaysOn.mockReturnValueOnce(throwError(() => new Error('no')));
    const done = vi.fn();
    situation.setAlwaysOn('guidance', true).subscribe(done);
    expect(done).not.toHaveBeenCalled();
    expect(notifications.open).toHaveBeenCalled();
    expect(situation.busy()).toBe(false);
  });
});
