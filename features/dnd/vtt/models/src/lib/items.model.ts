/** When an item's charges come back, from its text (go_dnd `VttItemRecharge`) */
export interface VttItemRechargeSchema {
  /** "1d6 + 1"; absent with all */
  dice?: string;
  all?: boolean;
  at: 'dawn' | 'dusk' | 'midnight';
}
/** A spell an item casts, and its cost (go_dnd `VttItemOption`) */
export interface VttItemOptionSchema {
  name: string;
  charges: number;
  /** more charges for a higher level, up to this many; 0: as many as it has */
  up_to?: number;
  /** the level the item casts it at, when it says */
  level?: number;
  spell_id: string;
  /** the spell's own level */
  spell_level: number;
}
/** What a command did to an item (go_dnd `VttItemUse`) */
export interface VttItemUseSchema {
  character_item_id: string;
  name: string;
  /** how many are left; 0: used up, and gone */
  quantity: number;
  charges_left?: number;
  charges_max?: number;
  /** the d20 its last charge rolled; on a 1, last_charge happens */
  last_charge_roll?: number;
  last_charge?: string;
  /** a recharge: how many came back, and each die */
  regained?: number;
  rolls?: number[];
  /** item.undo takes it, once, within the hour */
  undo_id?: string;
}
/** items.changed: read the character's items again */
export interface VttItemsChangedPayload {
  character_id: string;
}
/** items.recharged: what the clock recharged, or left to the players' roll */
export interface VttItemsRechargedPayload {
  character_id: string;
  items: {
    character_item_id: string;
    name: string;
    dice?: string;
    all?: boolean;
    regained?: number;
    rolls?: number[];
    pending?: boolean;
    charges_left: number;
    charges_max: number;
  }[];
  undo_id: string;
}
/** "regains 1d6 + 1 at dawn", "regains all at dusk" */
export const rechargeLine = (recharge: VttItemRechargeSchema): string =>
  `Regains ${recharge.all ? 'all' : recharge.dice} at ${recharge.at}`;
