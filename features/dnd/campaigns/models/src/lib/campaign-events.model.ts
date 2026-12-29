import type { CampaignLogEvent } from './campaign-log.model';
import type { CampaignEvent } from './inventory.model';

/** Whose play changed (hit points, effects, slots, uses, Always on): their sheets read their card again */
export interface CharacterChangedEvent {
  type: 'character.changed';
  campaign_id: string;
  character_ids: string[];
  by: string;
  at: string;
}

/** What GET /campaigns/{id}/events sends: the data of an SSE message named by its type */
export type CampaignStreamEvent = CampaignEvent | CampaignLogEvent | CharacterChangedEvent;

export const CAMPAIGN_STREAM_EVENT_TYPES: readonly CampaignStreamEvent['type'][] = [
  'inventory.changed',
  'log.added',
  'log.updated',
  'log.removed',
  'log.cleared',
  'character.changed',
];
