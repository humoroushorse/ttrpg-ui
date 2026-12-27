import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  provideAppInitializer,
  provideZonelessChangeDetection,
  // provideZoneChangeDetection
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { appRoutes } from './app.routes';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { AppTheme, SHARED_THEME_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/shared/theme/models';
import { provideSharedLocalStorage } from '@ttrpg-ui/shared/local-storage/data-access';
import { SHARED_CORE_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/shared/core/models';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { AUTH_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/features/auth/models';
import { HttpClient, provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { AppConfigService } from './service/app-config.service';
import { LocationStrategy } from '@angular/common';
import { CoreErrorHandler } from '@ttrpg-ui/shared/core/util';
import { EventPlanningModels } from '@ttrpg-ui/features/event-planning/models';
import { NativeDateAdapter, MAT_DATE_FORMATS, MAT_NATIVE_DATE_FORMATS, DateAdapter } from '@angular/material/core';
import { AuthInterceptors } from '@ttrpg-ui/features/auth/util';
import { provideSharedSnackbar } from '@ttrpg-ui/shared/notification/ui';

const themes: AppTheme[] = [
  { viewValue: 'dark', path: 'default-theme-dark.css', isDark: true },
  { viewValue: 'light', path: 'default-theme-light.css', isDark: false },
  { viewValue: 'teal-dark', path: 'teal-theme-dark.css', isDark: true },
  { viewValue: 'teal-light', path: 'teal-theme-light.css', isDark: false },
];

export const appConfig: ApplicationConfig = {
  providers: [
    provideAppInitializer(() => {
      const appConfigService = inject(AppConfigService);
      const httpClient = inject(HttpClient);
      const locationStrategy = inject(LocationStrategy);
      appConfigService.initializerFactory(httpClient, locationStrategy);
    }),
    // {
    //   provide: APP_INITIALIZER,
    //   useFactory: (appConfigService: AppConfigService, httpClient: HttpClient, locationStrategy: LocationStrategy) =>
    //     appConfigService.initializerFactory(httpClient, locationStrategy),
    //   deps: [AppConfigService, HttpClient, LocationStrategy],
    //   multi: true,
    // },
    provideZonelessChangeDetection(),
    // provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(appRoutes),
    provideAnimationsAsync(),
    provideSharedSnackbar({ horizontalPosition: 'center', verticalPosition: 'bottom' }),

    provideHttpClient(withXhr()),

    provideHttpClient(
      withXhr(),
      withInterceptors([AuthInterceptors.authInterceptor]),
      // withFetch()
    ),
    // {
    //   provide: HTTP_INTERCEPTORS,
    //   useClass: AuthInterceptors.AuthInterceptor,
    //   multi: true
    // },
    {
      provide: EventPlanningModels.Service.EVENT_PLANNING_API_SERVICE_CONFIG_TOKEN,
      useFactory: (appConfigService: AppConfigService) =>
        ({
          appConfig: appConfigService.appConfig,
          initialized: appConfigService.initialized,
        }) as EventPlanningModels.Service.EventPlanningApiServiceConfig,
      deps: [AppConfigService],
      // useValue: { baseUrl: '/ttrpg-event-planning-api' },
    },
    {
      provide: AUTH_SERVICE_CONFIG_TOKEN,
      useFactory: (appConfigService: AppConfigService) => ({
        appConfig: appConfigService.appConfig,
        initialized: appConfigService.initialized,
        authGuardAuthAppRouteBase: ['/', 'auth'],
        alreadyLoggedInGuardRedirectRoute: ['/', 'event-planning'],
      }),
      deps: [AppConfigService],
      // useValue: { baseUrl: '/ttrpg-event-planning-api' },
    },
    {
      provide: SHARED_THEME_SERVICE_CONFIG_TOKEN,
      useValue: { themes },
    },
    // its keys under the namespace; the user's go when the session ends
    provideSharedLocalStorage({ namespace: 'ttrpg-event-planning' }),
    {
      provide: SHARED_CORE_SERVICE_CONFIG_TOKEN,
      useValue: { appTitle: 'TTRPG' },
    },
    {
      provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
      useValue: { appearance: 'outline' },
    },
    { provide: DateAdapter, useClass: NativeDateAdapter },
    { provide: MAT_DATE_FORMATS, useValue: MAT_NATIVE_DATE_FORMATS },
    {
      provide: ErrorHandler,
      useClass: CoreErrorHandler,
    },
  ],
};
