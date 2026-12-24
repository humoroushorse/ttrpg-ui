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
}
