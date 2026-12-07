import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import {
  VttBadgeGroup,
  VttCommand,
  VttCommandResult,
  VttEvent,
  VttRoute,
  VttScene,
  VttTableLoad,
  VttToken,
  VttTokenLook,
} from './vtt.model';

/** A game's rules and looks for the table. Provided on the game's route */
export interface VttSystem<TData = unknown> {
  /**
   * What a route costs in the scene's units: its steps by the game's diagonal rule (5-5-5, 5-10-5),
   * or a gridless line's length, times `gridDistance`. Later also movement cost (difficult terrain)
   */
  distance(route: VttRoute, scene: VttScene): number;
  /** "30 ft" */
  label(distance: number, scene: VttScene): string;
  /** How to draw a token: its ring, badges, whether it's faded */
  look(token: VttToken<TData>): VttTokenLook;
  /** The badge groups (VttBadge.group) the viewer can show or hide, in the table's settings */
  badgeGroups?: readonly VttBadgeGroup[];
  /**
   * What a screen reader says for a token in the token list, after its name and before its place
   * ("hostile, bloodied, prone"): what its ring, badges and fading show. Without it, the name alone
   */
  describe?(token: VttToken<TData>): string;
}
export const VTT_SYSTEM = new InjectionToken<VttSystem>('VTT_SYSTEM');

/**
 * Where the table's data comes from: one event stream per table (a campaign, for D&D), and events name
 * their scene. Errors are `VttError`s. A game's transport usually has more methods for its own
 * commands; the core uses only these.
 */
export interface VttTransport<TData = unknown> {
  /**
   * The scene asked for (null: the viewer's current one), its tokens, and the seq to stream from.
   * `minSeq` is the newest seq the tab has applied (0: none): a server reading from replicas should
   * answer with a state that includes it, or the tab would go back in time and, when it reloaded for
   * that event, replay it and reload again
   */
  load(tableId: string, sceneId: string | null, minSeq: number): Observable<VttTableLoad<TData>>;
  /**
   * Events after `afterSeq`. Network drops are retried inside (EventSource does); the observable ends,
   * or errors, only when the connection is given up, and the store then loads again.
   */
  events(tableId: string, afterSeq: number): Observable<VttEvent<TData>>;
  send(tableId: string, command: VttCommand): Observable<VttCommandResult>;
}
export const VTT_TRANSPORT = new InjectionToken<VttTransport>('VTT_TRANSPORT');
