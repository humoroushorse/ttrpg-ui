/**
 * The campaign log (go_dnd `campaign_log.yaml`; docs/vtt/lld-dnd.md, "Campaign log"): chat, whispers and what happens
 * in play, each entry to its audience.
 */

/** The log's filters: chat, rolls, spells and abilities, items, rests and the clock, a fight's summary */
export type LogKind = 'chat' | 'rolls' | 'spells' | 'items' | 'rest_time' | 'combat';
export const LOG_KINDS: readonly LogKind[] = ['chat', 'rolls', 'spells', 'items', 'rest_time', 'combat'];

/** Each kind's name on the screen and its icon */
export const LOG_KIND_LABELS: Readonly<Record<LogKind, { label: string; icon: string }>> = {
  chat: { label: 'Chat', icon: 'chat' },
  rolls: { label: 'Rolls', icon: 'casino' },
  spells: { label: 'Spells and abilities', icon: 'auto_awesome' },
  items: { label: 'Items', icon: 'backpack' },
  rest_time: { label: 'Rest and time', icon: 'schedule' },
  combat: { label: 'Combat', icon: 'swords' },
};

/** Who sees an entry: everyone, the DMs, whoever wrote it, them and the DMs, or a whisper's sender and recipients */
export type LogAudience = 'all' | 'dms' | 'self' | 'self_dms' | 'users';

/** Who a member's rolls go to: everyone, them and the DMs, or only them */
export type RollShare = 'everyone' | 'dms' | 'self';
export const ROLL_SHARES: readonly { value: RollShare; label: string; icon: string }[] = [
  { value: 'everyone', label: 'Everyone', icon: 'groups' },
  { value: 'dms', label: 'Me and the DMs', icon: 'shield_person' },
  { value: 'self', label: 'Only me', icon: 'visibility' },
];

/**
 * One term of a roll (go_dnd `VttDiceTerm`): dice and what each rolled, a number, or a reference to the roller's
 * character (@DEX) filled in as a number
 */
export interface LogDiceTerm {
  sign: 1 | -1;
  count?: number;
  sides?: number;
  rolls?: number[];
  /** with advantage or disadvantage: which of the two d20s counted */
  kept?: number;
  /** keep the highest (kh) or lowest (kl) keep_count; the rest are dropped, by index in rolls */
  keep?: 'kh' | 'kl';
  keep_count?: number;
  dropped?: number[];
  value?: number;
  /** STR to CHA, PB */
  ref?: string;
  /** where it came from: typed in brackets, a reference's name, or the game's (advantage, Initiative) */
  label?: string;
}

/** What a roll entry's payload carries */
/** What a sheet roll is (go_dnd sheetroll) */
/** initiative: in a running fight where the character has none yet it becomes its initiative, else a log card */
export type SheetRollKind = 'attack' | 'damage' | 'save' | 'check' | 'skill' | 'initiative';
/** A log card's kind: a sheet roll's, or a save the game asked for (save.roll) */
export type LogRollKind = SheetRollKind | 'death' | 'concentration';

export type RollMode = 'normal' | 'advantage' | 'disadvantage';

/** How a versatile weapon is held for its damage */
export type RollGrip = 'one_handed' | 'two_handed';

export type RollAbility = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';

/** What a sheet roll came from */
export interface SheetRollSource {
  character_id: string;
  attack?: string;
  ability?: RollAbility;
  skill?: string;
  grip?: RollGrip;
  damage_type?: string;
}

/**
 * A roll from a character's sheet, built on the server (POST /campaigns/{id}/log/rolls, the table's roll.sheet).
 * With parent_entry_id, an attack roll's damage: its character and attack come from that entry.
 */
export interface SheetRollRequest {
  kind: SheetRollKind;
  character_id?: string;
  attack?: string;
  ability?: RollAbility;
  skill?: string;
  grip?: RollGrip;
  /** damage: one of the types the card offers (True Strike: radiant); the weapon's by default */
  damage_type?: string;
  mode?: RollMode;
  parent_entry_id?: string;
  /** offered bonuses and modes to use, by key (effect:<id>, condition:<code>) */
  use?: string[];
  /** bonuses and modes to leave off this roll (a player's: only what helps), and exhaustion */
  skip?: string[];
  /** rolled with real dice (the dice setting's players): what the player rolled */
  entered?: SheetRollEntered;
}
/**
 * A roll made with real dice, as the player tells it: its total (and whether the d20 that counted came up 20 or 1),
 * or for a save only its outcome. The server refuses a total the roll can't come to, saying the range
 */
export type SheetRollEntered = { total: number; natural?: 20 | 1 } | { outcome: 'passed' | 'failed' };
/**
 * Where a roll's numbers came from: the server's dice, real dice told (entered), or the browser's while offline (kept
 * on the device, never sent); none: the server's
 */
export type RollOrigin = 'server' | 'entered' | 'offline';
/** What a roll's dice can come to (go_dnd dice.Spread) */
export interface DiceSpread {
  min: number;
  max: number;
  average: number;
}

export interface LogRollPayload {
  /** the dice panel's or /r (dice), a sheet's roll (sheet) */
  source?: 'dice' | 'sheet';
  /** the game's own */
  roll?: 'initiative' | 'last_charge' | 'recharge';
  /** what it's for: "Stealth", "Fireball damage"; none on a manual roll */
  purpose?: string;
  expression?: string;
  mode?: RollMode;
  terms?: LogDiceTerm[];
  total?: number;
  item?: string;
  /** a recharge: the charges that came back */
  regained?: number;
  /** a sheet roll's, or a save the game asked for */
  kind?: LogRollKind;
  sheet?: SheetRollSource;
  /** an attack's: the damage its card offers, and its damage roll's entry once rolled */
  damage?: { attack: string; versatile?: boolean; types?: string[] };
  damage_entry_id?: string;
  /** a damage roll's: the attack it's for, and whether that was a natural 20 */
  parent_entry_id?: string;
  critical?: boolean;
  /** why the d20 had advantage or disadvantage: "Disadvantage: Poisoned" */
  mode_reasons?: string[];
  /** what the roll left off: "Bless" */
  skipped?: string[];
  origin?: RollOrigin;
  /** offline: when the copy of the character it was built from was loaded */
  offline_as_of?: string;
  /** entered: the d20 that counted came up 20 or 1, as told */
  natural?: 20 | 1;
  /** an entered save told only as passed or failed (no total); failed for one that failed without a roll */
  outcome?: 'passed' | 'failed';
  /** a save that failed without a roll, and why (Paralyzed): no terms */
  auto_fail?: string;
  /** entered: what its dice can come to; for damage that wasn't a critical hit, what one's could */
  expected?: DiceSpread;
  expected_critical?: DiceSpread;
  /** entered: the DM's note when the total only fits a critical hit */
  note?: string;
  /** a save the game asked for: a concentration save's DC, and what it did ("Two failures", "Kept") */
  dc?: number;
  result?: string;
}

/** A sheet roll as it would be built, nothing rolled (Show modifiers instead of rolling) */
export interface SheetRollPreview {
  purpose: string;
  kind: SheetRollKind;
  terms: LogDiceTerm[];
  mode: RollMode;
  mode_reasons?: string[];
  skipped?: string[];
  /** offered bonuses that would apply if used, each used up when it is */
  optional?: { key: string; label: string; die?: string; amount?: number; once?: boolean }[];
  /** a save that would fail without a roll, and why (Paralyzed) */
  auto_fail?: string;
}

/** The kind's tag on a sheet roll's card */
export const SHEET_ROLL_KIND_LABELS: Record<LogRollKind, string> = {
  attack: 'Attack',
  damage: 'Damage',
  save: 'Save',
  check: 'Check',
  skill: 'Skill check',
  initiative: 'Initiative',
  death: 'Death save',
  concentration: 'Concentration',
};

export interface CampaignLogEntry {
  id: string;
  /** null in a character's own log (a character with no campaign) */
  campaign_id: string | null;
  kind: LogKind;
  /** set while it belongs to a fight */
  encounter_id: string | null;
  audience: LogAudience;
  /** a whisper's recipients (user ids) */
  recipients: string[];
  character_id: string | null;
  /** who wrote it; null once their account is gone */
  user_id: string | null;
  /** the name it shows under, as it was when written */
  speaker: string;
  body: string;
  payload: LogRollPayload & Record<string, unknown>;
  edited_at: string | null;
  created_at: string;
}

export interface CampaignLogPage {
  entries: CampaignLogEntry[];
  more: boolean;
}

export interface CampaignLogQuery {
  before?: string;
  after?: string;
  /** none: every kind */
  kinds?: readonly LogKind[];
  campaignOnly?: boolean;
  limit?: number;
}

export interface CampaignLogMessage {
  body: string;
  /** a whisper's; none: everyone */
  recipients?: string[];
  /** one of the sender's own characters in the campaign */
  character_id?: string | null;
}

/** A DM's clear: nothing set clears everything */
export interface CampaignLogClear {
  kinds?: LogKind[];
  campaign_only?: boolean;
  older_than_days?: number;
}

export interface CampaignLogSettings {
  roll_share: RollShare;
}

/** The log's events, on the campaign's stream and the table's */
export type LogEventType = 'log.added' | 'log.updated' | 'log.removed' | 'log.cleared';
export const LOG_EVENT_TYPES: readonly LogEventType[] = ['log.added', 'log.updated', 'log.removed', 'log.cleared'];

export interface CampaignLogEvent {
  type: LogEventType;
  campaign_id: string;
  by: string;
  at: string;
  /** log.added and log.updated */
  entry?: CampaignLogEntry;
  /** log.removed */
  entry_id?: string;
}

/** What the log shows: some kinds (none: every one), and whether a fight's entries are left out */
export interface LogFilter {
  kinds: readonly LogKind[];
  campaignOnly: boolean;
}
export const LOG_FILTER_ALL: LogFilter = { kinds: [], campaignOnly: false };

/**
 * The natural 20 or 1 of a roll's d20s, each counting one die ("1d20 + 1d4", advantage, 2d20kh1, initiative): called
 * out only when just one d20 rolled it, and not when one rolled a 20 and another a 1; an entered roll's as told;
 * null otherwise
 */
export function naturalD20(entry: CampaignLogEntry): number | null {
  if (entry.payload.origin === 'entered') return entry.payload.natural ?? null;
  const kept = (entry.payload.terms ?? [])
    .filter((t) => t.sides === 20 && t.rolls)
    .map((t) => (t.rolls ?? []).filter((_, i) => !(t.dropped ?? []).includes(i)))
    .filter((rolls) => rolls.length === 1)
    .map(([roll]) => roll);
  const crits = kept.filter((n) => n === 20).length;
  const fumbles = kept.filter((n) => n === 1).length;
  if (crits === 1 && !fumbles) return 20;
  if (fumbles === 1 && !crits) return 1;
  return null;
}
