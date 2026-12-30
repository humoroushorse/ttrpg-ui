import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';

type Entry = DndCampaignModels.Log.CampaignLogEntry;
type Member = DndCampaignModels.Campaigns.CampaignMember;
type Term = DndCampaignModels.Log.LogDiceTerm;

/** note: one line (spells, items, rests, the clock) */
export type LogEntryStyle = 'chat' | 'roll' | 'note';

export interface LogTermView {
  /** "+", "−", or "" on a first term that adds */
  sign: string;
  dice: { value: number; dropped: boolean }[];
  value: string | null;
  label: string;
  /** "1d20, advantage: 17 (4 dropped)", "DEX: +3" */
  detail: string;
}

export interface LogDamageView {
  attack: string;
  versatile: boolean;
  /** the weapon's first; empty when there's only one */
  types: string[];
  critical: boolean;
  /** whoever rolled the attack, and DMs */
  mayRoll: boolean;
  rolled: { id: string; total: number | null; types: string } | null;
  /** <character id>:<attack key>, or the attack's name in entries from before keys */
  key: string;
}

export interface LogEnteredView {
  /** "Passed" or "Failed": a save told without a total */
  outcome: string | null;
  /** DMs only: "1d8 + 3: 4 to 11, average 7.5", then the critical hit's */
  range: string[];
  /** DMs only: why the total looks off (it fits only a critical hit) */
  note: string;
}

export interface LogEntryView {
  entry: Entry;
  style: LogEntryStyle;
  mine: boolean;
  /** "You (Cleric)", "You", "Aria" */
  speaker: string;
  /** while the log was open */
  deleted: boolean;
  /** "to Cass and you" */
  whisperTo: string;
  /** "Only you", "You and the DMs", "DMs only" */
  privacy: string;
  /** "Manual roll", "Fireball damage" */
  title: string;
  /** "1d20 + 1d4 + @DEX" */
  rolled: string;
  terms: LogTermView[];
  total: number | null;
  /** "8 slashing, 4 radiant" */
  damageTypes: string;
  /** only on a roll that counts one d20 */
  natural: 'crit' | 'fumble' | null;
  entered: LogEnteredView | null;
  /** why a save failed without a roll ("Paralyzed") */
  autoFail: string | null;
  offline: boolean;
  /** ISO: when the copy of the character it was built from was loaded */
  offlineAsOf: string | null;
  /** "Attack", "Skill check" */
  kindLabel: string;
  damage: LogDamageView | null;
  /** whoever rolled it, and DMs: "Add Bardic Inspiration (1d6)" */
  offered: { key: string; label: string }[];
  /** "Bardic Inspiration, Guidance" */
  added: string;
  /** a divider goes above it */
  fightStarts: boolean;
  /** its date goes above it */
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
  // entered: rolled at the table, so no rolls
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

/** to one place: "7.5", "12" */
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

/** empty when no part has a type, or the dice were told rather than rolled */
export function damageByType(terms: readonly Term[]): string {
  if (!terms.some((t) => t.damage_type) || terms.some((t) => t.sides && !t.rolls?.length)) return '';
  const totals = new Map<string, number>();
  for (const term of terms) {
    const dropped = term.dropped ?? [];
    const amount = term.sides
      ? (term.rolls ?? []).reduce((sum, roll, i) => (dropped.includes(i) ? sum : sum + roll), 0)
      : (term.value ?? 0);
    const type = term.damage_type ?? 'untyped';
    totals.set(type, (totals.get(type) ?? 0) + term.sign * amount);
  }
  return [...totals].map(([type, amount]) => `${Math.max(amount, 0)} ${type}`).join(', ');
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
    rolled: rolledId ? rolledDamage(rolledId, byId.get(rolledId)) : null,
    key: `${payload.sheet.character_id}:${payload.damage.key ?? payload.damage.attack}`,
  };
}

function offeredOf(entry: Entry, mayAdd: boolean): LogEntryView['offered'] {
  const payload = entry.payload;
  if (!mayAdd || payload.source !== 'sheet' || !payload.sheet || payload.origin === 'offline') return [];
  // the attack is settled once its damage is rolled
  if (payload.damage_entry_id) return [];
  return (payload.optional ?? []).map((die) => {
    const amount = die.amount ?? 0;
    const what = die.die ?? (amount < 0 ? `${amount}` : `+${amount}`);
    return { key: die.key, label: `Add ${die.label} (${what})` };
  });
}

function rolledDamage(id: string, entry: Entry | undefined): NonNullable<LogDamageView['rolled']> {
  return { id, total: entry?.payload.total ?? null, types: damageByType(entry?.payload.terms ?? []) };
}

export const logEntryElementId = (entryId: string): string => `dnd-log-entry-${entryId}`;

/** a day's key in the viewer's time zone, given by the caller's date pipe */
export type DayOf = (iso: string) => string;

/** oldest first */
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
      speaker: mine ? (entry.character_id ? `You (${entry.speaker})` : 'You') : entry.speaker,
      deleted: options.deleted.includes(entry.id),
      whisperTo: whisper ? `to ${names.join(', ')}` : '',
      privacy: whisper ? '' : privacyOf(entry, mine),
      title: titleOf(entry),
      rolled,
      terms: roll ? (entry.payload.terms ?? []).map((t, j) => termView(t, j === 0)) : [],
      total: roll && !entered?.outcome ? (entry.payload.total ?? null) : null,
      damageTypes: roll && entry.payload.kind === 'damage' ? damageByType(entry.payload.terms ?? []) : '',
      autoFail: entry.payload.auto_fail ?? null,
      natural: d20 === 20 ? 'crit' : d20 === 1 ? 'fumble' : null,
      entered,
      offline: entry.payload.origin === 'offline',
      offlineAsOf: entry.payload.offline_as_of ?? null,
      kindLabel: entry.payload.kind ? DndCampaignModels.Log.SHEET_ROLL_KIND_LABELS[entry.payload.kind] : '',
      damage: roll ? damageOf(entry, byId, mine, options.dm) : null,
      offered: roll ? offeredOf(entry, mine || options.dm) : [],
      added: (entry.payload.added ?? []).join(', '),
      fightStarts: !!entry.encounter_id && entry.encounter_id !== previous?.encounter_id,
      dayStarts: !previous || options.dayOf(previous.created_at) !== options.dayOf(entry.created_at),
      icon: DndCampaignModels.Log.LOG_KIND_LABELS[entry.kind].icon,
      canEdit: style === 'chat' && mine,
      canDelete: style === 'chat' && (mine || options.dm),
      canReply: style === 'chat' && whisper && options.replies,
    };
  });
}

/** a whisper's sender and its other recipients, without the viewer */
export function replyTo(entry: Entry, viewerId: string | null): string[] {
  const everyone = [entry.user_id, ...entry.recipients].filter((id): id is string => !!id && id !== viewerId);
  return [...new Set(everyone)];
}
