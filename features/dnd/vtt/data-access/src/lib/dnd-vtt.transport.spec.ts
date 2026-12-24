import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttTransport } from './dnd-vtt.transport';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';

const STATE: DndVttModels.Vtt.VttStateSchema = {
  user_id: 'u2',
  role: 'player',
  seq: 1,
  scene: null,
  tokens: [],
  settings: DndVttModels.Vtt.DND_TABLE_SETTINGS_DEFAULT,
};

const ANA: DndVttModels.PlayerView.DndViewAs = { userId: 'u2', name: 'Ana' };

describe('DndVttTransport, player view', () => {
  let transport: DndVttTransport;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        DndVttTransport,
        {
          provide: DND_API_CONFIG,
          useValue: { appConfig: signal({ APP_TTRPG_DND__API_BASE_PATH: '/api' }), initialized: true },
        },
      ],
    });
    transport = TestBed.inject(DndVttTransport);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const stateParams = (load: () => void) => {
    load();
    const request = http.expectOne((r) => r.url === '/api/vtt/campaigns/c1/state');
    const params = request.request.params;
    request.flush(STATE);
    return { viewAs: params.get('view_as'), scene: params.get('scene') };
  };

  it("reads the state as the player, on the DM's scene whatever scene the table asks for", () => {
    transport.setViewAs(ANA, 's1');
    expect(stateParams(() => transport.load('c1', 's2', 0).subscribe())).toEqual({ viewAs: 'u2', scene: 's1' });
  });

  it('reads it as a new player', () => {
    transport.setViewAs(DndVttModels.PlayerView.NEW_PLAYER, 's1');
    expect(stateParams(() => transport.load('c1', null, 0).subscribe())).toEqual({ viewAs: 'new', scene: 's1' });
  });

  it('reads as the DM again once the view ends', () => {
    transport.setViewAs(ANA, 's1');
    transport.setViewAs(null);
    expect(stateParams(() => transport.load('c1', null, 0).subscribe())).toEqual({ viewAs: null, scene: null });
  });

  it("reads a character's card as the player", () => {
    transport.setViewAs(ANA, 's1');
    transport.character('c1', 'ch1').subscribe();
    const request = http.expectOne((r) => r.url === '/api/vtt/campaigns/c1/characters/ch1');
    expect(request.request.params.get('view_as')).toBe('u2');
    request.flush({});
  });

  it('refuses every write while viewing, sending nothing', async () => {
    transport.setViewAs(ANA, 's1');
    const refusal = { status: 409, message: "You're viewing as Ana. Switch back to do that." };
    await expect(
      firstValueFrom(transport.command('c1', { type: 'token.move', scene_id: 's1', token_id: 't1', x: 1, y: 1 })),
    ).rejects.toEqual(refusal);
    await expect(
      firstValueFrom(transport.send('c1', { type: 'ping', sceneId: 's1', at: { x: 0, y: 0 } })),
    ).rejects.toEqual(refusal);
    await expect(firstValueFrom(transport.setActiveScene('c1', 's2'))).rejects.toEqual(refusal);
    await expect(firstValueFrom(transport.deleteScene('s1'))).rejects.toEqual(refusal);
  });
});
