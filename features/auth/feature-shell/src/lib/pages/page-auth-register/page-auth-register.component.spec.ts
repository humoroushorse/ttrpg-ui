import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { SharedModels } from '@ttrpg-ui/shared/models';
import { AUTH_SERVICE_CONFIG_TOKEN, AuthServiceConfig } from '@ttrpg-ui/features/auth/models';
import { SHARED_CORE_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/shared/core/models';
import { SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/shared/local-storage/models';
import { PageAuthRegisterComponent } from './page-auth-register.component';

@Component({ template: '' })
class BlankComponent {}

const USER_URL = 'http://test/auth/user';

describe('PageAuthRegisterComponent', () => {
  let fixture: ComponentFixture<PageAuthRegisterComponent>;
  let http: HttpTestingController;
  let page: HTMLElement;
  let snackbars: SharedModels.Notification.SnackbarOptions[];

  beforeEach(async () => {
    snackbars = [];
    const config: AuthServiceConfig = {
      appConfig: signal({ APP_TTRPG_EVENT_PLANNING__API_BASE_PATH: '', AUTH_BASE_URL: 'http://test' }),
      authGuardAuthAppRouteBase: ['/', 'auth'],
      alreadyLoggedInGuardRedirectRoute: ['/', 'home'],
    };
    await TestBed.configureTestingModule({
      imports: [PageAuthRegisterComponent],
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', component: BlankComponent }]),
        { provide: AUTH_SERVICE_CONFIG_TOKEN, useValue: config },
        { provide: SHARED_CORE_SERVICE_CONFIG_TOKEN, useValue: { appTitle: 'TTRPG' } },
        { provide: SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN, useValue: { namespace: 'test' } },
        // Material's snackbar loads after the test would end
        {
          provide: SharedModels.Notification.SNACKBAR_OPENER,
          useValue: (options: SharedModels.Notification.SnackbarOptions) => {
            snackbars.push(options);
            return of(null);
          },
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PageAuthRegisterComponent);
    page = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  const type = (label: string, value: string) => {
    const field = [...page.querySelectorAll('mat-form-field')].find((f) =>
      f.querySelector('mat-label')?.textContent?.trim().startsWith(label),
    );
    const input = field?.querySelector('input') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  const fillIn = () => {
    type('First name', 'Aria');
    type('Last name', 'Vale');
    type('Email', 'aria@example.com');
    type('Username', 'aria');
    type('Password again', 'secret-password');
    type('Password', 'secret-password');
  };

  const submit = async () => {
    page.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };

  /** the answer goes through the form's submission before the page shows it: check until it does */
  const eventually = (check: () => void) =>
    vi.waitFor(async () => {
      await fixture.whenStable();
      check();
    });

  const errorsShown = () => [...page.querySelectorAll('mat-error')].map((e) => e.textContent?.trim());

  it('sends the account without the repeated password', async () => {
    fillIn();
    await submit();
    const request = http.expectOne(USER_URL);
    expect(request.request.body).toEqual({
      firstName: 'Aria',
      lastName: 'Vale',
      email: 'aria@example.com',
      userName: 'aria',
      password: 'secret-password',
    });
    request.flush({ sub: 'u1' });
    await eventually(() => expect(TestBed.inject(Router).url).toBe('/auth/login'));
    expect(snackbars).toEqual([{ message: 'Account created. Log in to start.', state: 'success' }]);
  });

  it("doesn't send passwords that don't match", async () => {
    fillIn();
    type('Password again', 'something-else');
    await submit();
    http.expectNone(USER_URL);
    expect(errorsShown()).toContain("The passwords don't match");
  });

  it('shows a taken username on its field', async () => {
    fillIn();
    await submit();
    http
      .expectOne(USER_URL)
      .flush({ error: 'username_taken', message: 'That username is taken' }, { status: 409, statusText: 'Conflict' });
    await eventually(() => expect(errorsShown()).toContain('That username is taken. Try another.'));
    expect(page.querySelector('[role="alert"]')).toBeNull();
    // focused, so the error is read out with the field
    expect(document.activeElement?.getAttribute('autocomplete')).toBe('username');
  });

  it('says so under the form when the server is down', async () => {
    fillIn();
    await submit();
    http
      .expectOne(USER_URL)
      .flush({ error: 'auth_unavailable', message: 'unavailable' }, { status: 503, statusText: 'Unavailable' });
    await eventually(() =>
      expect(page.querySelector('[role="alert"]')?.textContent).toContain('Something went wrong on our side'),
    );
  });
});
