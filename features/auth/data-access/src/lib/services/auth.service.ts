import { computed, inject, Injectable, signal } from '@angular/core';
import {
  AuthServiceConfig,
  AUTH_SERVICE_CONFIG_TOKEN,
  AuthResponse,
  UserIdToken,
} from '@ttrpg-ui/features/auth/models';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import {
  catchError,
  firstValueFrom,
  from,
  interval,
  map,
  Observable,
  of,
  startWith,
  take,
  tap,
  throwError,
} from 'rxjs';
import { Router } from '@angular/router';
import { RegisterUserInput } from 'features/auth/models/src/lib/models/models';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { UserModels } from '@ttrpg-ui/features/user/models';
import { SharedAppEvents, SharedTabSyncService } from '@ttrpg-ui/shared/core/data-access';

/** The Web Lock tabs take to refresh the session one at a time */
const REFRESH_LOCK = 'ttrpg-auth-refresh';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  // Removed proactive refresh - now handled by HTTP interceptor on 401 errors

  private readonly router = inject(Router);

  private readonly sharedNotificationService = inject(SharedNotificationService);

  private readonly authServiceConfig: AuthServiceConfig = inject(AUTH_SERVICE_CONFIG_TOKEN);

  public authGuardAuthAppBaseRoute = signal<string[]>(
    this.authServiceConfig.authGuardAuthAppRouteBase ? [...this.authServiceConfig.authGuardAuthAppRouteBase] : ['/'],
  ).asReadonly();

  public authGuardAuthAppLoginRoute = computed<string[]>(() => {
    return [...this.authGuardAuthAppBaseRoute(), 'login'];
  });

  public authGuardAuthAppRegisterRoute = computed<string[]>(() => {
    return [...this.authGuardAuthAppBaseRoute(), 'register'];
  });

  public alreadyLoggedInGuardRedirectRoute = signal<string[]>(
    this.authServiceConfig.alreadyLoggedInGuardRedirectRoute ?? ['/', 'home'],
  ).asReadonly();

  private apiBaseUrl = computed(() => this.authServiceConfig.appConfig().AUTH_BASE_URL || '');

  private readonly http = inject(HttpClient);

  private readonly sharedLocalStorageService = inject(SharedLocalStorageService);

  private userTokenDecoded = signal<UserIdToken | null>(this.getUserToken());

  public readonly refreshTokenAtSecondsRemaining = 30;

  // NOTE: this will read from cookies every second (while in use)
  // TODO: maybe store the token end date when we get a new one and diff that instead every second
  public userTokenTimeRemaining$ = interval(1000).pipe(
    startWith(0),
    map(() => {
      return this.tokenTimeRemaining();
    }),
  );

  readonly authInfoKey = 'AuthService.userTokenDecoded';
  /** when any tab last refreshed the session (ms), so a tab that waited for another's refresh skips its own */
  private readonly refreshedAtKey = 'AuthService.refreshedAt';
  /** per tab (sessionStorage): where this tab was when it was sent to sign in */
  private readonly redirectUrlKey = 'ttrpg.auth.redirectUrl';

  private readonly tabs = inject(SharedTabSyncService);
  private readonly events = inject(SharedAppEvents);
  constructor() {
    this.userTokenDecoded.set(this.getUserToken());
    // Other tabs share the session (its cookies and the stored token), so they only say it changed.
    // Explicit sign-outs only: a tab whose refresh failed may be wrong about the rest (another tab's
    // refresh may have just succeeded), so it doesn't sign them out.
    this.tabs.on('auth.signed-out').subscribe(() => this.deleteAuthInfo());
    this.tabs.on('auth.refreshed').subscribe(() => this.userTokenDecoded.set(this.getUserToken()));
    this.tabs.on('auth.signed-in').subscribe(() => this.signedInElsewhere());
    // a tab left in the background for long may have missed those
    this.tabs.shown().subscribe(() => this.catchUp());
  }

  /**
   * The tab is back in view: whatever it missed while hidden, the stored session says where it stands now. Signed
   * out (or the session ran out): to the login page, remembering where it was; signed in, or as someone else: as
   * another tab's sign-in; a refreshed session: its token
   */
  private catchUp(): void {
    const before = this.userTokenDecoded();
    const now = this.getUserToken();
    if (before && !now) {
      this.deleteAuthInfo(!this.onAuthPage());
      return;
    }
    if (now && (!before || before.sub !== now.sub)) {
      this.signedInElsewhere();
      return;
    }
    if (now) this.userTokenDecoded.set(now);
  }
  /**
   * Someone signed in in another tab. The same user: pick up the session (and leave the login page).
   * Someone else: this tab's page is the old user's, and its requests now go as the new one, so it
   * starts over.
   */
  private signedInElsewhere(): void {
    const before = this.userTokenDecoded();
    const now = this.getUserToken();
    if (before && now && before.sub !== now.sub) {
      location.reload();
      return;
    }
    this.userTokenDecoded.set(now);
    if (now && this.onAuthPage()) this.leaveAuthPage();
  }

  private onAuthPage(url = this.router.url): boolean {
    const authBase = this.router.serializeUrl(this.router.createUrlTree(this.authGuardAuthAppBaseRoute()));
    return url.startsWith(authBase);
  }

  /** Signed in: back where this tab was sent from, else the default page */
  private leaveAuthPage(): void {
    const redirectUrl = this.getRedirectUrl();
    if (redirectUrl) {
      this.clearRedirectUrl();
      this.router.navigateByUrl(redirectUrl);
    } else {
      this.router.navigate(this.alreadyLoggedInGuardRedirectRoute());
    }
  }

  public _postSessionLogin(username: string, password: string) {
    const body = new URLSearchParams();
    body.set('username', username);
    body.set('password', password);

    const headers = new HttpHeaders({
      'Content-Type': 'application/x-www-form-urlencoded',
    });
    return this.http.post<AuthResponse>(`${this.apiBaseUrl()}/auth/session/token`, body, { headers });
  }

  /** Signs in and leaves the login page; a failure is the caller's to show (loginFailure) */
  public postSessionLogin(username: string, password: string): Observable<void> {
    return this._postSessionLogin(username, password).pipe(
      tap((next) => {
        this.userTokenDecoded.set(this.getUserToken(next.id_token));
        // cookie expiration
        const expiresInSeconds = next.refresh_expires_in; // Get expiration time from Keycloak response
        const expirationDate = new Date();
        expirationDate.setSeconds(expirationDate.getSeconds() + expiresInSeconds);
        this.sharedLocalStorageService.set<AuthResponse>(this.authInfoKey, next);
        this.tabs.post({ type: 'auth.signed-in' });
        this.leaveAuthPage();
      }),
      map(() => undefined),
    );
  }

  public getUserTokenDecoded() {
    return this.userTokenDecoded.asReadonly();
  }

  private getAuthResponse(): AuthResponse | null {
    return this.sharedLocalStorageService.get<AuthResponse>(this.authInfoKey);
  }

  /**
   * Routed to the login page, the tab remembers where it was (per tab), so signing in again, here or in another
   * tab, brings it back: a sign-out here or in another tab, or a session that ran out
   */
  private deleteAuthInfo(routeToLogin = true) {
    this.userTokenDecoded.set(null);
    this.sharedLocalStorageService.remove(this.authInfoKey);
    // whatever keeps data for the user clears its own: local storage's (provideSharedLocalStorage), the data kept
    // on the device (provideSharedPwa)
    this.events.publish({ type: 'session.ended' });
    if (!routeToLogin) return;
    const url = this.router.url;
    if (!this.onAuthPage(url)) this.setRedirectUrl(url);
    this.router.navigate(this.authGuardAuthAppLoginRoute());
  }

  /** The session ran out (its refresh failed) */
  public forceLogout() {
    this.deleteAuthInfo();
  }

  // Per tab: in localStorage, a tab signing in would take another tab's redirect (one sent to sign in
  // from the table would send the tab the user signed in from to that table instead)
  public setRedirectUrl(url: string): void {
    tabStorage()?.setItem(this.redirectUrlKey, url);
  }

  public getRedirectUrl(): string | null {
    return tabStorage()?.getItem(this.redirectUrlKey) ?? null;
  }

  public clearRedirectUrl(): void {
    tabStorage()?.removeItem(this.redirectUrlKey);
  }

  /**
   * Refreshes the session, one tab at a time (Web Locks): tabs that hit a 401 together would otherwise
   * send the same refresh token at once, and with Keycloak's "Revoke Refresh Token" on, all but one would
   * fail and sign themselves out. A tab that waited while another refreshed uses that refresh (the session
   * cookies are shared). True when the session is good again. Browsers without Web Locks (none current;
   * Safari since 15.4) refresh without waiting, as before.
   */
  public refreshSession(): Observable<boolean> {
    const asked = Date.now();
    const run = async (): Promise<boolean> => {
      if ((this.sharedLocalStorageService.get<number>(this.refreshedAtKey) ?? 0) >= asked) return true;
      return !!(await firstValueFrom(this._postSessionRefresh()));
    };
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    return from(locks ? locks.request(REFRESH_LOCK, run) : run());
  }

  public _postSessionRefresh() {
    return this.http.post<AuthResponse>(`${this.apiBaseUrl()}/auth/session/refresh`, {}).pipe(
      catchError((error: HttpErrorResponse) => {
        // Silently handle 404 errors (endpoint not found) - don't throw
        if (error.status === 404) {
          console.warn('Auth refresh endpoint not available:', error.message);
          return of(null as any);
        }

        // For 401 errors, the refresh token is invalid - return null so interceptor logs out
        if (error.status === 401) {
          console.warn('Refresh token invalid or expired, logging out');
          return of(null as any);
        }

        return throwError(() => error);
      }),
      tap((next) => {
        if (next) {
          // the new session's lifetimes count from now: without saving them, getUserToken would end the
          // session at the login's refresh expiry, however often it was refreshed since
          this.sharedLocalStorageService.set<AuthResponse>(this.authInfoKey, next);
          this.sharedLocalStorageService.set<number>(this.refreshedAtKey, Date.now());
          this.userTokenDecoded.set(this.getUserToken(next.id_token));
          this.tabs.post({ type: 'auth.refreshed' });
        }
      }),
    );
  }

  private _postSessionLogout() {
    return this.http.post<null>(`${this.apiBaseUrl()}/auth/session/logout`, {});
  }

  public postSessionLogout() {
    this._postSessionLogout()
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.deleteAuthInfo();
          this.tabs.post({ type: 'auth.signed-out' });
        },
        error: () => {
          // NOTE: the session won't be removed in this instance...
          this.deleteAuthInfo();
          this.tabs.post({ type: 'auth.signed-out' });
        },
      });
  }

  private tokenTimeRemaining(res?: AuthResponse | null): { auth: number; refresh: number } {
    const authResponse = res || this.getAuthResponse();
    if (!authResponse) return { auth: 0, refresh: 0 };
    const currentTimestamp = Math.floor(Date.now() / 1000);
    const userTokenDecoded = this.getUserToken(authResponse.id_token);
    if (!userTokenDecoded) return { auth: 0, refresh: 0 };
    const authExp = (authResponse.expires_in || 0) + userTokenDecoded['iat'];
    const refreshExp = (authResponse.refresh_expires_in || 0) + userTokenDecoded['iat'];
    return {
      auth: Math.max(authExp - currentTimestamp, 0),
      refresh: Math.max(refreshExp - currentTimestamp, 0),
    };
  }

  public getUserToken(token: string | null = null): UserIdToken | null {
    if (!token) {
      const cookieAuthResponse = this.getAuthResponse();
      const tokenTimeRemaining = this.tokenTimeRemaining(cookieAuthResponse);

      if (!cookieAuthResponse) {
        return null;
      }

      if (tokenTimeRemaining.refresh <= 0) {
        this.deleteAuthInfo(false);
        return null;
      }

      // Don't proactively refresh - let backend 401 trigger refresh via interceptor
      token = cookieAuthResponse.id_token;
    }

    try {
      const decoded = this.decodeJwt<UserIdToken>(token);
      return decoded;
    } catch (error) {
      console.error('[AuthService] Failed to decode token:', error);
      return null;
    }
  }

  public getUser() {
    const headers = new HttpHeaders({
      'Authorization': 'Bearer ',
    });
    return this.http.get<AuthResponse>(`${this.apiBaseUrl()}/auth/user`, { headers });
  }

  private _postUser(user: RegisterUserInput): Observable<string> {
    const headers = new HttpHeaders({
      'Authorization': 'Bearer ',
    });
    return this.http.post<string>(`${this.apiBaseUrl()}/auth/user`, user, { headers });
  }

  /** Creates the account and goes to the login page; a failure is the caller's to show (registerFailure) */
  public register(user: RegisterUserInput): Observable<void> {
    return this._postUser(user).pipe(
      tap(() => {
        this.sharedNotificationService
          .open({ message: 'Account created. Log in to start.', state: 'success' })
          .subscribe();
        this.router.navigate(this.authGuardAuthAppLoginRoute());
      }),
      map(() => undefined),
    );
  }

  private _deleteUser(): Observable<null> {
    const headers = new HttpHeaders({
      'Authorization': 'Bearer ',
    });
    return this.http.delete<null>(`${this.apiBaseUrl()}/auth/user`, { headers });
  }

  public deleteUser(): void {
    this._deleteUser()
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.deleteAuthInfo();
        },
      });
  }

  getCurrentUser(): Observable<UserModels.Schemas.UserSchema | null> {
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
    });
    return this.http
      .get<UserModels.Schemas.UserSchema>(`${this.apiBaseUrl()}/auth/user`, {
        headers,
        observe: 'response',
      })
      .pipe(map((r) => r.body));
  }

  updateCurrentUser(body: UserModels.Schemas.PutUserInput): Observable<UserModels.Schemas.UserSchema | null> {
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
    });
    return this.http
      .put<UserModels.Schemas.UserSchema>(`${this.apiBaseUrl()}/auth/user`, body, {
        headers,
        observe: 'response',
      })
      .pipe(map((r) => r.body));
  }

  private decodeJwt<T>(token: string): T {
    const [, payload] = token.split('.');

    if (!payload) {
      throw new Error('Invalid JWT');
    }

    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');

    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`)
        .join(''),
    );

    return JSON.parse(json) as T;
  }
}

/** This tab's sessionStorage; null on the server or when the browser blocks it */
function tabStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}
