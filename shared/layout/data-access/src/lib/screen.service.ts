import { BreakpointObserver } from '@angular/cdk/layout';
import { computed, inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { LayoutModels } from '@ttrpg-ui/shared/layout/models';

const STEPS = LayoutModels.Screen.SCREEN_STEPS_REM;
// em in a media query is the browser's own font size, as rem is by default
const MEDIUM = `(min-width: ${STEPS.medium}em)`;
const WIDE = `(min-width: ${STEPS.wide}em)`;

/**
 * The screen's room, for what the whole app does with it (panels as a bottom sheet on a phone, the view settings).
 * Layout in SCSS uses container queries instead, and a table goes by its own width.
 */
@Injectable({ providedIn: 'root' })
export class SharedScreenService {
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly matches = toSignal(
    this.breakpoints.observe([MEDIUM, WIDE]).pipe(map((state) => state.breakpoints)),
    { initialValue: { [MEDIUM]: false, [WIDE]: false } as Record<string, boolean> },
  );

  readonly profile = computed<LayoutModels.Screen.ScreenProfile>(() => {
    const matches = this.matches();
    if (matches[WIDE]) return 'wide';
    return matches[MEDIUM] ? 'medium' : 'compact';
  });
  readonly compact = computed(() => this.profile() === 'compact');
}
