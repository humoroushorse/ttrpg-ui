/** A move's from or to: the party's stash, or one of the campaign's characters (its id) */
export type InventoryEnd = 'stash' | (string & {});

/** Coins by kind: cp, sp, ep, gp, pp */
export type Coin = 'pp' | 'gp' | 'ep' | 'sp' | 'cp';
export type Currency = Partial<Record<Coin, number>>;

/** Most valuable first */
export const COINS: readonly Coin[] = ['pp', 'gp', 'ep', 'sp', 'cp'];

/** An item in the party's stash */
export interface StashItem {
  id: string;
  item_id: string | null;
  item_name: string | null;
  item_slug: string | null;
  custom_name: string | null;
  custom_description: string | null;
  quantity: number;
  note: string | null;
  category: string | null;
  subcategory: string | null;
  rarity: string | null;
  requires_attunement: boolean;
  /** from its text ("has 7 charges"); absent when it names none */
  charges_max?: number;
  charges_used: number;
  quest: boolean;
  /** the DMs' only */
  holder_hidden?: boolean;
}

/** What holds a quest item; hidden: a character, and a DM keeps who from players */
export type QuestHolder = 'stash' | 'character' | 'hidden';

export interface QuestItem {
  /** the stash's or the character's item row */
  id: string;
  held_by: QuestHolder;
  character_id?: string;
  character_name?: string;
  name: string;
  item_slug: string | null;
  rarity: string | null;
  category: string | null;
  subcategory: string | null;
  quantity: number;
  /** the DMs' only */
  holder_hidden?: boolean;
}

export interface InventoryCharacter {
  id: string;
  name: string;
  owner_username?: string;
  /** the caller may give away what it carries */
  can_edit: boolean;
}

/** GET /campaigns/{id}/inventory, and every inventory write's answer */
export interface CampaignInventory {
  campaign_id: string;
  currency: Currency;
  items: StashItem[];
  quest_items: QuestItem[];
  characters: InventoryCharacter[];
  viewer: { dm: boolean };
}

/** POST /campaigns/{id}/inventory/items, and PATCH .../items/{item_id} (item_id creating only) */
export interface StashItemFields {
  item_id?: string;
  custom_name?: string | null;
  custom_description?: string | null;
  quantity?: number;
  note?: string | null;
  charges_used?: number;
  /** the DMs' */
  quest?: boolean;
  holder_hidden?: boolean;
}

/** POST /campaigns/{id}/inventory/moves; quantity: how many of the stack, default all */
export interface InventoryMove {
  item_id: string;
  from: InventoryEnd;
  to: InventoryEnd;
  quantity?: number;
}

/** POST /campaigns/{id}/inventory/coins */
export interface InventoryCoins {
  from: InventoryEnd;
  to: InventoryEnd;
  currency: Currency;
}

/** POST /campaigns/{id}/inventory/split */
export interface InventorySplit {
  shares: { character_id: string; currency: Currency }[];
}

/** What changed in an inventory */
export type InventoryChangeKind =
  'stash.added' | 'stash.updated' | 'stash.removed' | 'item.moved' | 'item.flagged' | 'coins.moved' | 'coins.split';

/** A campaign stream's event (GET /campaigns/{id}/events), the data of an SSE message named by its type */
export interface CampaignEvent {
  type: 'inventory.changed';
  campaign_id: string;
  kind?: InventoryChangeKind;
  /** whose inventory changed */
  character_ids?: string[];
  /** to read out; absent for a quest item whose holder the DMs hide */
  message?: string;
  by: string;
  /** the write's Op-Id: the tab that sent it knows it's its own */
  op_id?: string;
  at: string;
  trace_id?: string;
}

export const CAMPAIGN_EVENT_TYPES: readonly CampaignEvent['type'][] = ['inventory.changed'];

/** The rarities in the catalog's words, lowest first */
export type Rarity = 'common' | 'uncommon' | 'rare' | 'very rare' | 'legendary' | 'artifact';
export const RARITIES: readonly Rarity[] = ['common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact'];

/** A catalog rarity as one of RARITIES ("Very Rare", "rarity varies" → null) */
export function rarityOf(value: string | null | undefined): Rarity | null {
  const lower = (value ?? '').trim().toLowerCase();
  return (RARITIES as readonly string[]).includes(lower) ? (lower as Rarity) : null;
}
