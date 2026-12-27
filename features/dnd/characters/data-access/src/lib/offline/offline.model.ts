import type { PwaModels } from '@ttrpg-ui/shared/pwa/models';
import type { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import type { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import type { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';

/** The open characters kept on the device, the most recent first */
export const OFFLINE_CHARACTERS_KEPT = 10;
/** Rolls made offline, kept per character */
export const OFFLINE_ROLLS_KEPT = 50;

/** The dnd app's data on the device (SharedIndexedDb): the characters opened here, and the rolls made offline */
export const DND_DEVICE_DATA: PwaModels.Pwa.IndexedDbConfig = {
  name: 'ttrpg-dnd',
  version: 1,
  stores: [
    { name: 'characters', keyPath: 'characterId', indexes: [{ name: 'savedAt', keyPath: 'savedAt' }] },
    { name: 'offline-rolls', keyPath: 'id', indexes: [{ name: 'characterId', keyPath: 'characterId' }] },
  ],
};

/** The last loaded copy of a character, for its sheet offline: each part as the server last answered it */
export interface OfflineCharacter {
  characterId: string;
  /** when a part was last saved (ms since 1970) */
  savedAt: number;
  character?: DndCharacterModels.Characters.CharacterDetail;
  /** at its current level */
  sheet?: DndCharacterModels.Sheet.CharacterSheet;
  card?: DndVttModels.Vtt.VttCharacterCardSchema;
  /** its campaign, for who rolls and the header's link */
  campaign?: DndCampaignModels.Campaigns.CampaignSchema;
  situation?: DndCharacterModels.Situation.RollSituation;
}

/** A roll made offline, kept on the device as its log entry would be (never sent) */
export interface OfflineRoll {
  id: string;
  characterId: string;
  /** ms since 1970 */
  rolledAt: number;
  entry: DndCampaignModels.Log.CampaignLogEntry;
}
