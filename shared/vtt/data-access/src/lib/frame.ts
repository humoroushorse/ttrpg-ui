import { InjectionToken } from '@angular/core';

/** Runs a callback before the next frame; returns a cancel. Tests provide one that runs at once */
export type VttFrameScheduler = (callback: () => void) => () => void;

export const VTT_FRAME = new InjectionToken<VttFrameScheduler>('VTT_FRAME', {
  providedIn: 'root',
  factory: () => (callback) => {
    const id = requestAnimationFrame(() => callback());
    return () => cancelAnimationFrame(id);
  },
});
