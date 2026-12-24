import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PageDndSpellsViewAllComponent } from './page-dnd-spells-view-all.component';
import { SHARED_CORE_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/shared/core/models';
import { SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/shared/local-storage/models';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';

describe('PageDndSpellsViewAllComponent', () => {
  let component: PageDndSpellsViewAllComponent;
  let fixture: ComponentFixture<PageDndSpellsViewAllComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PageDndSpellsViewAllComponent],
      providers: [
        provideHttpClient(withXhr()),
        provideRouter([]),
        {
          provide: SHARED_CORE_SERVICE_CONFIG_TOKEN,
          useValue: { appTitle: 'Test' },
        },
        {
          provide: SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN,
          useValue: { storageKeyPrefix: 'test' },
        },
        {
          provide: DND_API_CONFIG,
          useValue: {
            appConfig: () => ({
              APP_TTRPG_DND__API_BASE_PATH: 'http://test/api',
            }),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PageDndSpellsViewAllComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
