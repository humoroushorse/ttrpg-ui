import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { DndSpellApiService } from './dnd-spells-api.service';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';

describe('DndSpellApiService', () => {
  let service: DndSpellApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        {
          provide: DND_API_CONFIG,
          useValue: { appConfig: () => ({ APP_TTRPG_DND__API_BASE_PATH: 'http://test' }) },
        },
      ],
    });
    service = TestBed.inject(DndSpellApiService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
