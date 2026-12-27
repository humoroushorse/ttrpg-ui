import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  isDevMode,
  provideAppInitializer,
  provideZonelessChangeDetection,
  // provideZoneChangeDetection
} from '@angular/core';
import { provideRouter, withComponentInputBinding, withRouterResources } from '@angular/router';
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
import { AuthInterceptors } from '@ttrpg-ui/features/auth/util';
import { provideSharedSnackbar } from '@ttrpg-ui/shared/notification/ui';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';
import { dndRefLoader } from './service/dnd-ref-loader';
import { dndSpellSearch } from './service/dnd-spell-search';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';
import { provideSharedPwa } from '@ttrpg-ui/shared/pwa/data-access';
import { DND_DEVICE_DATA } from '@ttrpg-ui/features/dnd/characters/data-access';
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
      // returned so bootstrap waits for app.config.json
      return appConfigService.initializerFactory(httpClient, locationStrategy);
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
    // route `resources` arrive as component inputs
    provideRouter(appRoutes, withComponentInputBinding(), withRouterResources()),
    provideAnimationsAsync(),
    provideSharedSnackbar({ horizontalPosition: 'center', verticalPosition: 'bottom' }),
    // the service worker (a development build has none) and the open characters kept on the device
    provideSharedPwa({ enabled: !isDevMode(), indexedDb: DND_DEVICE_DATA }),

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
    // every dnd API service: one config, the base path from app.config.json
    {
      provide: DND_API_CONFIG,
      useFactory: (appConfigService: AppConfigService) => ({ appConfig: appConfigService.appConfig }),
      deps: [AppConfigService],
    },
    // the popups of references in catalog text
    { provide: DndCatalogModels.Refs.DND_REF_LOADER, useFactory: dndRefLoader },
    // the add-effect dialog's spell picker (a root service's dialog sees only these providers)
    { provide: DndCatalogModels.SpellSearch.DND_SPELL_SEARCH, useFactory: dndSpellSearch },
    {
      provide: AUTH_SERVICE_CONFIG_TOKEN,
      useFactory: (appConfigService: AppConfigService) => ({
        appConfig: appConfigService.appConfig,
        initialized: appConfigService.initialized,
        authGuardAuthAppRouteBase: ['/', 'auth'],
        alreadyLoggedInGuardRedirectRoute: ['/', 'dnd'],
      }),
      deps: [AppConfigService],
      // useValue: { baseUrl: '/ttrpg-dnd-api' },
    },
    {
      provide: SHARED_THEME_SERVICE_CONFIG_TOKEN,
      useValue: { themes },
    },
    // its keys under the namespace; the user's go when the session ends
    provideSharedLocalStorage({ namespace: 'ttrpg-dnd' }),
    {
      provide: SHARED_CORE_SERVICE_CONFIG_TOKEN,
      useValue: { appTitle: 'TTRPG' },
    },
    {
      provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
      useValue: { appearance: 'outline' },
    },
    {
      provide: ErrorHandler,
      useClass: CoreErrorHandler,
    },
  ],
};
