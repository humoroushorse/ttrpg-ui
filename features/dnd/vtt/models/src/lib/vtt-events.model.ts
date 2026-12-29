import type { VttTokenHealthSchema } from './play.model';
import type { VttSceneSchema, VttTableSettingsSchema } from './vtt-scene.model';
import type { VttTokenSchema } from './vtt-token.model';

/** The event types the stream sends (`event:` lines) */
export const VTT_EVENT_TYPES = [
  'scene.created',
  'scene.updated',
  'scene.trashed',
  'scene.restored',
  'scene.activated',
  'scene.start_saved',
  'scene.reset',
  'table.updated',
  'curtain.changed',
  'member.moved',
  'member.updated',
  'member.left',
  'token.added',
  'token.updated',
  'token.moved',
  'token.removed',
  'token.went',
  'token.can_move',
  'token.away',
  'area.added',
  'area.updated',
  'area.removed',
  'area.entered',
  'link.added',
  'link.updated',
  'link.removed',
  'measure.shown',
  'measure.cleared',
  'measure.dragged',
  'play.updated',
  'clock.changed',
  'items.changed',
  'items.recharged',
  'character.updated',
  'encounter.started',
  'encounter.updated',
  'encounter.turned',
  'encounter.ended',
  'combatant.down',
  'spell.started',
  'spell.updated',
  'spell.ended',
  'spell.instant',
  'move.requested',
  'move.refused',
  'campaign.deleted',
  'ping',
  'reload',
] as const;
export type VttEventType = (typeof VTT_EVENT_TYPES)[number];

export interface VttEventSchema {
  /** absent or 0 for pings and reload */
  seq?: number;
  type: VttEventType;
  scene_id?: string | null;
  actor_id?: string | null;
  created_at?: string;
  payload: unknown;
}

export interface VttTokenPayload {
  token: VttTokenSchema;
}
export interface VttMovePayload {
  token_id: string;
  x: number;
  y: number;
  /** a DM's move allowing a player's move.request */
  request_id?: string;
}
export interface VttRemovePayload {
  token_id: string;
}
export interface VttCanMovePayload {
  tokens: { token_id: string; can_move: boolean }[];
}
export interface VttScenePayload {
  scene: VttSceneSchema;
}
export interface VttTrashPayload {
  scene_ids: string[];
}
export interface VttCharacterUpdatedPayload {
  character_id: string;
  health: VttTokenHealthSchema;
}
export interface VttTableUpdatedPayload {
  settings: VttTableSettingsSchema;
}
/** DMs only */
export interface VttStartSavedPayload {
  start_saved_at: string;
  /** how many tokens the start holds */
  tokens: number;
}
export interface VttActivatedPayload {
  /** for DMs the new active scene; for players the one they're on now */
  scene_id: string | null;
}
export interface VttMemberMovedPayload {
  user_id: string;
  /** null: back to the active scene */
  scene_id: string | null;
}
export interface VttPingPayload {
  x: number;
  y: number;
  user_id: string;
}
export interface VttReloadPayload {
  reason: string;
}
