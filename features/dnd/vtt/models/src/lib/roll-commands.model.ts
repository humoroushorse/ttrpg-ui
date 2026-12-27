import type { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import type { DndShare } from './dice.model';
import type { DndRollMode } from './vtt.model';

/** dice.roll: the dice panel's roll or a /r line; needs no scene */
export interface DndDiceRollCommand {
  type: 'dice.roll';
  /** dice, or a /r line: "1d20 + @DEX adv # Stealth" */
  expression: string;
  mode?: DndRollMode;
  audience?: DndShare;
  /** what it's for; left out, a manual roll */
  purpose?: string;
  /** the character spoken as, for @DEX and the name */
  character_id?: string | null;
}

/**
 * roll.sheet: a roll the server builds from a character's sheet, like POST /campaigns/{id}/log/rolls but in the
 * scene's fight; parent_entry_id: an attack card's damage (its character and attack are the attack's)
 */
export interface DndSheetRollCommand {
  type: 'roll.sheet';
  kind: 'attack' | 'damage' | 'save' | 'check' | 'skill';
  character_id?: string;
  attack?: string;
  ability?: 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
  skill?: string;
  grip?: 'one_handed' | 'two_handed';
  /** damage: one of the types the card offers (True Strike: radiant) */
  damage_type?: string;
  mode?: DndRollMode;
  parent_entry_id?: string;
  /** offered bonuses and modes to use, and ones to leave off, by key */
  use?: string[];
  skip?: string[];
  /** rolled with real dice (the campaign's play.dice players): the total told, or a save's outcome */
  entered?: DndCampaignModels.Log.SheetRollEntered;
}
/**
 * save.roll: a death save while dying, or the concentration save waiting (health's concentration_save_dc), rolled
 * from the sheet and applied; with entered, what was rolled at the table
 */
export interface DndSaveRollCommand {
  type: 'save.roll';
  character_id: string;
  save: 'death' | 'concentration';
  mode?: DndRollMode;
  use?: string[];
  skip?: string[];
  entered?: DndCampaignModels.Log.SheetRollEntered;
}
/** health.revive: a dead character back with 1 hit point, its saves cleared (its effects stay) */
export interface DndReviveCommand {
  type: 'health.revive';
  character_id: string;
}
