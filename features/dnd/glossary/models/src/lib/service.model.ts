import { InjectionToken, Signal } from '@angular/core';

/** What the API service needs: the app config (loaded at startup, so a signal) holding the base path */
export interface DndGlossaryApiServiceConfig {
  appConfig: Signal<{
    APP_TTRPG_DND__API_BASE_PATH: string;
  }>;
  initialized: boolean;
}

/** Provided by the app (app.config.ts), from AppConfigService */
export const DND_GLOSSARY_API_SERVICE_CONFIG_TOKEN = new InjectionToken<DndGlossaryApiServiceConfig>(
  'Dnd Glossary API Service Config',
);
