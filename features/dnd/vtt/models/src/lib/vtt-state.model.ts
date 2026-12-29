import type { VttAreaSchema } from './area.model';
import type { DndPlaySettings, VttClockSchema } from './dice.model';
import type { VttEncounterSchema } from './encounter.model';
import type { VttSceneLink } from './link.model';
import type { VttSharedMeasureSchema } from './measure.model';
import type { VttViewingSchema } from './player-view.model';
import type { VttActiveSpellSchema } from './spells.model';
import type { DndVttRole, VttSceneSchema, VttTableSettingsSchema } from './vtt-scene.model';
import type { VttTokenSchema } from './vtt-token.model';

/** A player a DM moved off the active scene, and where to */
export interface VttMemberSceneSchema {
  user_id: string;
  scene_id: string;
}

export interface VttStateSchema {
  /** the caller's dnd.user id, as events name them */
  user_id: string;
  role: DndVttRole;
  /** stream from here */
  seq: number;
  /** DMs only */
  active_scene_id?: string | null;
  /** null when there's nothing to show yet */
  scene: VttSceneSchema | null;
  tokens: VttTokenSchema[];
  /** the scene's shared measures the caller may see, one a user */
  measures?: VttSharedMeasureSchema[];
  /** the campaign's play settings: who rolls the game's dice, its parts of the day */
  play?: DndPlaySettings;
  /** the campaign's time in its world */
  clock?: VttClockSchema;
  /** the scene's areas the caller may see */
  areas?: VttAreaSchema[];
  /** the campaign's active spells of characters the caller sees in full */
  active_spells?: VttActiveSpellSchema[];
  /** the scene's links the caller may see; a player gets only their ends on this scene */
  links?: VttSceneLink[];
  /** DMs only */
  members?: VttMemberSceneSchema[];
  settings: VttTableSettingsSchema;
  encounter?: VttEncounterSchema | null;
  /** players: fights on other scenes they play a combatant in, followed from here */
  fights_elsewhere?: VttEncounterSchema[];
  /** DMs only */
  curtain?: VttCurtainSchema;
  /** a player behind the DM's curtain: no scene, tokens or encounter */
  curtained?: boolean;
  /** behind the curtain: the characters the caller may change, shown as cards */
  character_ids?: string[];
  /** player view: whom a DM is seeing it as (user_id and role are theirs) */
  viewing?: VttViewingSchema;
}

/** The DM's curtain: down for every player but those it's lifted for; curtain.changed's payload (DMs) */
export interface VttCurtainSchema {
  down: boolean;
  /** only while it's down */
  lifted_user_ids?: string[];
}
