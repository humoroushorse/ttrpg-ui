import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';

type Entry = DndCampaignModels.Log.CampaignLogEntry;
type Member = DndCampaignModels.Campaigns.CampaignMember;
type Term = DndCampaignModels.Log.LogDiceTerm;

/** How an entry is drawn: a chat bubble, a roll's card, or a one-line note (spells, items, rests, the clock) */
export type LogEntryStyle = 'chat' | 'roll' | 'note';

/** One term of a roll's breakdown row: its sign, each die (or the number), and where it came from */
export interface LogTermView {
  /** "+", "−"; none on a first term that adds */
  sign: string;
  dice: { value: number; dropped: boolean }[];
  /** a number's own text */
  value: string | null;
  label: string;
  /** the expand's line: "1d20, advantage: 17 (4 dropped)", "DEX: +3" */
  detail: string;
}

/** An attack roll's damage, as its card offers it */
export interface LogDamageView {
  attack: string;
  versatile: boolean;
  /** the damage types to pick from, the weapon's first (True Strike: and radiant); empty when there's one */
  types: string[];
  /** the attack came up a natural 20: the damage dice are doubled */
  critical: boolean;
  /** whoever rolled the attack, or a DM */
  mayRoll: boolean;
  /** the damage roll once made: its entry, and its total when the list has it */
  rolled: { id: string; total: number | null } | null;
  /** <character id>:<attack key> (the name in entries from before keys) */
  key: string;
}

/** A roll made with real dice and told (payload origin entered) */
export interface LogEnteredView {
  /** a save told only as "Passed" or "Failed"; null when a total was told */
  outcome: string | null;
  /**
   * For DMs: what the dice can come to, and on a critical hit ("1d8 + 3: 4 to 11, average 7.5"); empty for the rest
   * (with no campaign there's no DM)
   */
  range: string[];
  /** for DMs: why the total looks off (it fits only a critical hit); empty for the rest */
  note: string;
}

export interface LogEntryView {
  entry: Entry;
  style: LogEntryStyle;
  /** the viewer wrote it */
  mine: boolean;
  /** deleted while the log was open */
  deleted: boolean;
  /** "to Cass and you"; empty for everyone */
  whisperTo: string;
  /** a roll or a note only some see: "Only you", "You and the DMs", "DMs only" */
  privacy: string;
  /** a roll's: what it's for ("Manual roll", "Fireball damage"), its terms and total */
  title: string;
  /** what was rolled, without where each part came from: "1d20 + 1d4 + @DEX" */
  rolled: string;
  terms: LogTermView[];
  total: number | null;
  /** a roll that counts one d20 and rolled a natural 20 or 1 */
  natural: 'crit' | 'fumble' | null;
  /** rolled with real dice and told; null for the server's */
  entered: LogEnteredView | null;
  /** a save that failed without a roll, and why ("Paralyzed"); null for one that was rolled */
  autoFail: string | null;
  /** rolled in the browser while offline, kept on the device */
  offline: boolean;
  /** an offline roll's: when the copy of the character it was built from was loaded (ISO) */
  offlineAsOf: string | null;
  /** a sheet roll's tag: "Attack", "Skill check"; empty for the rest */
  kindLabel: string;
  damage: LogDamageView | null;
  /** the first of a fight's entries: a divider goes above it */
  fightStarts: boolean;
  /** the first of a day's entries: its date goes above it */
  dayStarts: boolean;
  icon: string;
  canEdit: boolean;
  canDelete: boolean;
  canReply: boolean;
}

function memberName(members: readonly Member[], userId: string, viewerId: string | null): string {
  if (userId === viewerId) return 'you';
  return members.find((m) => m.user_id === userId)?.username ?? 'someone';
}

function privacyOf(entry: Entry, mine: boolean): string {
  switch (entry.audience) {
    case 'self':
      return mine ? 'Only you' : 'Only them';
    case 'self_dms':
      return mine ? 'You and the DMs' : 'Them and the DMs';
    case 'dms':
      return 'DMs only';
    default:
      return '';
  }
}

function termView(term: Term, first: boolean): LogTermView {
  const sign = term.sign < 0 ? '−' : first ? '' : '+';
  const label = term.label ?? '';
  if (!term.sides) {
    const value = String(term.value ?? 0);
    return { sign, dice: [], value, label, detail: `${label || 'Bonus'}: ${term.sign < 0 ? '−' : '+'}${value}` };
  }
  const rolls = term.rolls ?? [];
  const keep = term.keep && term.count !== 1 ? `${term.keep}${term.keep_count ?? 1}` : '';
  const name = `${term.count}d${term.sides}${keep}${label ? `, ${label}` : ''}`;
  // an entered roll's dice were rolled at the table: only what they were
  if (!rolls.length) return { sign, dice: [], value: null, label, detail: name };
  const dropped = term.dropped ?? [];
  const dice = rolls.map((value, i) => ({ value, dropped: dropped.includes(i) }));
  const kept = dice.filter((d) => !d.dropped).map((d) => d.value);
  const gone = dice.filter((d) => d.dropped).map((d) => d.value);
  const left = gone.length ? ` (${gone.join(', ')} dropped)` : '';
  return { sign, dice, value: null, label, detail: `${name}: ${kept.join(', ')}${left}` };
}

function rolledOf(terms: readonly Term[]): string {
  return terms
    .map((term, i) => {
      const keep = term.keep && term.count !== 1 ? `${term.keep}${term.keep_count ?? 1}` : '';
      const text = term.sides
        ? `${term.count}d${term.sides}${keep}`
        : term.ref
          ? `@${term.ref}`
          : String(term.value ?? 0);
      if (i === 0) return term.sign < 0 ? `-${text}` : text;
      return `${term.sign < 0 ? '-' : '+'} ${text}`;
    })
    .join(' ');
}

/** "7.5", "12", "13.8": an average to one place */
function averageText(average: number): string {
  return String(Math.round(average * 10) / 10);
}

function spreadLine(what: string, spread: DndCampaignModels.Log.DiceSpread): string {
  return `${what}: ${spread.min} to ${spread.max}, average ${averageText(spread.average)}`;
}

function enteredOf(entry: Entry, rolled: string, dm: boolean): LogEnteredView | null {
  const payload = entry.payload;
  if (payload.origin !== 'entered') return null;
  const outcome = payload.outcome ? (payload.outcome === 'passed' ? 'Passed' : 'Failed') : null;
  const range: string[] = [];
  if (dm && payload.expected) range.push(spreadLine(rolled, payload.expected));
  if (dm && payload.expected_critical) range.push(spreadLine('On a critical hit', payload.expected_critical));
  return { outcome, range, note: dm ? (payload.note ?? '') : '' };
}

function titleOf(entry: Entry): string {
  const payload = entry.payload;
  if (payload.purpose) return payload.purpose;
  return payload.source === 'dice' ? 'Manual roll' : 'Roll';
}

function damageOf(entry: Entry, byId: ReadonlyMap<string, Entry>, mine: boolean, dm: boolean): LogDamageView | null {
  const payload = entry.payload;
  if (payload.kind !== 'attack' || !payload.damage || !payload.sheet) return null;
  const rolledId = payload.damage_entry_id;
  return {
    attack: payload.damage.attack,
    versatile: !!payload.damage.versatile,
    types: payload.damage.types ?? [],
    critical: DndCampaignModels.Log.naturalD20(entry) === 20,
    mayRoll: mine || dm,
    rolled: rolledId ? { id: rolledId, total: byId.get(rolledId)?.payload.total ?? null } : null,
    key: `${payload.sheet.character_id}:${payload.damage.key ?? payload.damage.attack}`,
  };
}

/** The id an entry's list item has, for a link to it */
export const logEntryElementId = (entryId: string): string => `dnd-log-entry-${entryId}`;

/** a day's key in the viewer's time zone, given by the caller's date pipe */
export type DayOf = (iso: string) => string;

/** The entries as the list draws them, oldest first */
export function logEntryViews(
  entries: readonly Entry[],
  options: {
    deleted: readonly string[];
    viewerId: string | null;
    members: readonly Member[];
    dm: boolean;
    replies: boolean;
    dayOf: DayOf;
  },
): LogEntryView[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  return entries.map((entry, i) => {
    const mine = !!entry.user_id && entry.user_id === options.viewerId;
    const style: LogEntryStyle = entry.kind === 'chat' ? 'chat' : entry.kind === 'rolls' ? 'roll' : 'note';
    const roll = style === 'roll' && !!entry.payload.terms?.length;
    const d20 = roll ? DndCampaignModels.Log.naturalD20(entry) : null;
    const whisper = entry.audience === 'users';
    const names = entry.recipients.map((id) => memberName(options.members, id, options.viewerId));
    const previous = entries[i - 1];
    const rolled = rolledOf(entry.payload.terms ?? []);
    const entered = roll ? enteredOf(entry, rolled, options.dm) : null;
    return {
      entry,
      style,
      mine,
      deleted: options.deleted.includes(entry.id),
      whisperTo: whisper ? `to ${names.join(', ')}` : '',
      privacy: whisper ? '' : privacyOf(entry, mine),
      title: titleOf(entry),
      rolled,
      terms: roll ? (entry.payload.terms ?? []).map((t, j) => termView(t, j === 0)) : [],
      total: roll && !entered?.outcome ? (entry.payload.total ?? null) : null,
      autoFail: entry.payload.auto_fail ?? null,
      natural: d20 === 20 ? 'crit' : d20 === 1 ? 'fumble' : null,
      entered,
      offline: entry.payload.origin === 'offline',
      offlineAsOf: entry.payload.offline_as_of ?? null,
      kindLabel: entry.payload.kind ? DndCampaignModels.Log.SHEET_ROLL_KIND_LABELS[entry.payload.kind] : '',
      damage: roll ? damageOf(entry, byId, mine, options.dm) : null,
      fightStarts: !!entry.encounter_id && entry.encounter_id !== previous?.encounter_id,
      dayStarts: !previous || options.dayOf(previous.created_at) !== options.dayOf(entry.created_at),
      icon: DndCampaignModels.Log.LOG_KIND_LABELS[entry.kind].icon,
      canEdit: style === 'chat' && mine,
      canDelete: style === 'chat' && (mine || options.dm),
      canReply: style === 'chat' && whisper && options.replies,
    };
  });
}

/** A whisper's reply goes to its sender and the other recipients, not the viewer */
export function replyTo(entry: Entry, viewerId: string | null): string[] {
  const everyone = [entry.user_id, ...entry.recipients].filter((id): id is string => !!id && id !== viewerId);
  return [...new Set(everyone)];
}
