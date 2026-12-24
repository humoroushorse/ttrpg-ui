import { InjectionToken, Signal } from '@angular/core';

/** What the dnd API's services need: the app config (loaded at startup, so a signal) holding its base path */
export interface DndApiConfig {
  appConfig: Signal<{
    APP_TTRPG_DND__API_BASE_PATH: string;
  }>;
}

/** One token for every service of the dnd API, provided once by the app (app.config.ts) from AppConfigService */
export const DND_API_CONFIG = new InjectionToken<DndApiConfig>('Dnd API config');
