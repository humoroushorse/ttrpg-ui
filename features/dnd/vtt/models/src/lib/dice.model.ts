import type { DndRollMode } from './encounter.model';
/** Who sees a dice panel roll or a shown measure: everyone, the caller and the DMs, or the caller alone */
export type DndShare = 'everyone' | 'dms' | 'self';
export const DND_SHARES: readonly DndShare[] = ['everyone', 'dms', 'self'];
/** One term of a roll: dice with what each rolled, or a number (go_dnd `VttDiceTerm`) */
export interface VttDiceTermSchema {
  sign: 1 | -1;
  count?: number;
  sides?: number;
  rolls?: number[];
  /** with advantage or disadvantage: which of the two d20s counted */
  kept?: number;
  value?: number;
}
/** A dice panel roll (go_dnd `VttDiceRoll`); dice.rolled's payload */
export interface VttDiceRollSchema {
  id: string;
  user_id: string;
  /** who rolled it */
  name: string;
  /** tidied: "1d8 + 3d10 + 4" */
  expression: string;
  mode: DndRollMode;
  terms: VttDiceTermSchema[];
  total: number;
  audience: DndShare;
  created_at: string;
}
/** A part of the day's role: items that recharge at dawn or dusk do so at its start */
export type DndDayRole = 'dawn' | 'dusk';
/** A part of the day, from start (minutes after midnight, a quarter hour) to the next part's */
export interface DndDayPart {
  name: string;
  start: number;
  role?: DndDayRole;
}
/** Earth's hours, with Twilight after Dusk (go_dnd `clock.DefaultParts`) */
export const DND_DAY_PARTS_DEFAULT: readonly DndDayPart[] = [
  { name: 'Midnight', start: 0 },
  { name: 'Dawn', start: 300, role: 'dawn' },
  { name: 'Morning', start: 420 },
  { name: 'Midday', start: 660 },
  { name: 'Afternoon', start: 780 },
  { name: 'Dusk', start: 1020, role: 'dusk' },
  { name: 'Twilight', start: 1080 },
  { name: 'Evening', start: 1140 },
  { name: 'Night', start: 1320 },
];
/** The campaign's play settings (campaign.settings.play): who rolls the game's dice, and its parts of the day */
export interface DndPlaySettings {
  dice: 'app' | 'players';
  /** sorted by start */
  day_parts: DndDayPart[];
}
/** play.updated */
export interface VttPlayUpdatedPayload {
  play: DndPlaySettings;
}
export const DND_PLAY_DEFAULT: DndPlaySettings = { dice: 'app', day_parts: [...DND_DAY_PARTS_DEFAULT] };
/** The campaign's time in its world (go_dnd `VttClock`) */
export interface VttClockSchema {
  day: number;
  /** minutes after midnight, in quarter hours; without exact, its part of the day's start */
  minute: number;
  exact: boolean;
  /** the part of the day it's in */
  part: string;
}
export const DND_CLOCK_DEFAULT: VttClockSchema = { day: 1, minute: 420, exact: false, part: 'Morning' };
/** clock.changed: what it went past, each once */
export interface VttClockChangedPayload {
  clock: VttClockSchema;
  passed: { kind: 'dawn' | 'dusk' | 'midnight'; day: number }[];
}
/** "05:00" */
export const clockTime = (minute: number): string =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
