import { Component, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { AUTH_SERVICE_CONFIG_TOKEN, AuthServiceConfig } from '@ttrpg-ui/features/auth/models';
import { SHARED_CORE_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/shared/core/models';
import { SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/shared/local-storage/models';
import { AuthService } from './auth.service';

@Component({ template: '' })
class BlankComponent {}

const TABLE_URL = '/dnd/campaigns/c1/table?scene=s2';

describe('AuthService', () => {
  let service: AuthService;
  let router: Router;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    const config: AuthServiceConfig = {
      appConfig: signal({ APP_TTRPG_EVENT_PLANNING__API_BASE_PATH: '', AUTH_BASE_URL: 'http://test' }),
      authGuardAuthAppRouteBase: ['/', 'auth'],
      alreadyLoggedInGuardRedirectRoute: ['/', 'home'],
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', component: BlankComponent }]),
        { provide: AUTH_SERVICE_CONFIG_TOKEN, useValue: config },
        { provide: SHARED_CORE_SERVICE_CONFIG_TOKEN, useValue: { apiUrl: 'http://test' } },
        { provide: SHARED_LOCAL_STORAGE_SERVICE_CONFIG_TOKEN, useValue: { namespace: 'test' } },
      ],
    });
    service = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('remembers the page a sign-out leaves, so signing in again goes back to it', async () => {
    await router.navigateByUrl(TABLE_URL);
    service.postSessionLogout();
    http.expectOne('http://test/auth/session/logout').flush(null);
    expect(service.getRedirectUrl()).toBe(TABLE_URL);
  });

  it('remembers it when the session runs out too', async () => {
    await router.navigateByUrl(TABLE_URL);
    service.forceLogout();
    expect(service.getRedirectUrl()).toBe(TABLE_URL);
  });

  it('catches up on a sign-out it missed while in the background', async () => {
    await router.navigateByUrl(TABLE_URL);
    // signed in as this tab last knew it; the stored session went with another tab's sign-out while this one slept
    (service as unknown as { userTokenDecoded: WritableSignal<unknown> }).userTokenDecoded.set({ sub: 'u1' });
    window.dispatchEvent(new Event('pageshow'));
    expect(service.getUserTokenDecoded()()).toBeNull();
    expect(service.getRedirectUrl()).toBe(TABLE_URL);
  });

  it("doesn't remember the login page itself", async () => {
    await router.navigateByUrl('/auth/login');
    service.forceLogout();
    expect(service.getRedirectUrl()).toBeNull();
  });
});
