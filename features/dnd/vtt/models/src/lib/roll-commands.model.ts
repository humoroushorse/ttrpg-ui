import type { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import type { DndShare } from './dice.model';
import type { DndRollMode } from './encounter.model';

/** dice.roll: the dice panel's roll or a /r line */
export interface DndDiceRollCommand {
  type: 'dice.roll';
  /** "1d20 + @DEX adv # Stealth" */
  expression: string;
  mode?: DndRollMode;
  audience?: DndShare;
  /** left out: a manual roll */
  purpose?: string;
  /** whose @DEX and name */
  character_id?: string | null;
}

/** roll.sheet: the server builds the roll from the character's sheet */
export interface DndSheetRollCommand extends DndCampaignModels.Log.SheetRollRequest {
  type: 'roll.sheet';
}

/** save.roll: a death save, or the concentration save waiting; the result is applied to the character */
export interface DndSaveRollCommand {
  type: 'save.roll';
  character_id: string;
  save: 'death' | 'concentration';
  mode?: DndRollMode;
  use?: string[];
  skip?: string[];
  entered?: DndCampaignModels.Log.SheetRollEntered;
}

/** health.revive: back at 1 hit point, death saves cleared, effects kept */
export interface DndReviveCommand {
  type: 'health.revive';
  character_id: string;
}
