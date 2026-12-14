import { inject, Injectable, Signal, signal, DOCUMENT } from '@angular/core';
import { AppTheme, SharedThemeServiceConfig, SHARED_THEME_SERVICE_CONFIG_TOKEN } from '@ttrpg-ui/shared/theme/models';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { SharedTabSyncService } from '@ttrpg-ui/shared/core/data-access';

@Injectable({
  providedIn: 'root',
})
export class SharedThemeService {
  private readonly document: Document = inject(DOCUMENT);
  private readonly sharedLocalStorageService = inject(SharedLocalStorageService);
  private readonly config: SharedThemeServiceConfig = inject(SHARED_THEME_SERVICE_CONFIG_TOKEN);
  private readonly tabs = inject(SharedTabSyncService);
  private themes$ = signal<AppTheme[]>([]);
  private activeTheme$ = signal<AppTheme | null>(null);
  /** the theme whose stylesheet has loaded: what CSS variables say now */
  private appliedTheme$ = signal<AppTheme | null>(null);
  constructor() {
    this.themes$.set(this.config.themes);
    this.activeTheme$.set(this.storedTheme() ?? this.themes$()[0]);
    this.loadTheme();
    // another tab picked a theme: it's already in storage (and a tab back in view may have missed the message)
    const follow = () => {
      const theme = this.storedTheme();
      if (theme && theme.viewValue !== this.activeTheme$()?.viewValue) {
        this.activeTheme$.set(theme);
        this.loadTheme();
      }
    };
    this.tabs.on('theme.changed').subscribe(follow);
    this.tabs.shown().subscribe(follow);
  }
  private getLocalStorageKey(key: string) {
    return `SharedThemeService.${key}`;
  }
  private storedTheme(): AppTheme | null {
    return this.sharedLocalStorageService.get<AppTheme>(this.getLocalStorageKey('activeTheme$'));
  }
  getThemes(): Signal<AppTheme[]> {
    return this.themes$.asReadonly();
  }
  getActiveTheme(): Signal<AppTheme | null> {
    return this.activeTheme$.asReadonly();
  }
  /** Changes once the theme's stylesheet has loaded, for code that reads its CSS variables (the table's canvas) */
  getAppliedTheme(): Signal<AppTheme | null> {
    return this.appliedTheme$.asReadonly();
  }
  /** The new stylesheet goes in beside the old one, which is removed once the new one loads: no unstyled flash */
  loadTheme(): void {
    const head = this.document.getElementsByTagName('head')[0] as HTMLHeadElement;
    const theme = this.activeTheme$();
    const newLink = this.document.createElement('link');
    newLink.rel = 'stylesheet';
    newLink.href = theme?.path || '';
    newLink.setAttribute('data-theme-link', '');
    const settle = () => {
      // a later pick may have replaced this one while it loaded
      if (!newLink.isConnected) return;
      for (const old of Array.from(this.document.querySelectorAll('link[data-theme-link]'))) {
        if (old !== newLink) old.remove();
      }
      newLink.id = 'theme-link';
      this.appliedTheme$.set(theme);
    };
    newLink.addEventListener('load', settle, { once: true });
    newLink.addEventListener('error', settle, { once: true });
    // the stylesheet that was there before this service existed (none, or one from the index.html)
    this.document.getElementById('theme-link')?.setAttribute('data-theme-link', '');
    for (const pending of Array.from(this.document.querySelectorAll('link[data-theme-link]:not([id])'))) {
      pending.remove();
    }
    head.appendChild(newLink);
  }
  setTheme(theme: AppTheme): void {
    this.sharedLocalStorageService.set<AppTheme>(this.getLocalStorageKey('activeTheme$'), theme);
    this.activeTheme$.set(theme);
    this.loadTheme();
    this.tabs.post({ type: 'theme.changed' });
  }
}
