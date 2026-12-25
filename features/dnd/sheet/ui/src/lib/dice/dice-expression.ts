import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
type Term = DndVttModels.Dice.VttDiceTermSchema;
/**
 * Dice expressions as the server reads them (go_dnd `internal/dice`): terms joined by + or -, a space with no sign
 * a +, a die with no count one, kh or kl keeping the highest or lowest of a term's dice (4d6kh3), @DEX and the like
 * for the roller's character, and a label in brackets after any term (1d4[Guidance]). The server checks again and
 * rolls; this is for the panel's buttons, Average, and the fields' messages.
 */
export const DICE_LIMITS = {
  length: 200,
  terms: 10,
  dice: 100,
  minSides: 2,
  maxSides: 100,
  constant: 1000,
  label: 40,
};
export const STANDARD_DICE = [4, 6, 8, 10, 12, 20, 100] as const;
/** the names @ fills in from the roller's character, with what each is */
export const DICE_REFS: readonly { ref: string; hint: string }[] = [
  { ref: 'STR', hint: 'Strength modifier' },
  { ref: 'DEX', hint: 'Dexterity modifier' },
  { ref: 'CON', hint: 'Constitution modifier' },
  { ref: 'INT', hint: 'Intelligence modifier' },
  { ref: 'WIS', hint: 'Wisdom modifier' },
  { ref: 'CHA', hint: 'Charisma modifier' },
  { ref: 'PB', hint: 'Proficiency bonus' },
];
export type DiceParse = { terms: Term[]; error: null } | { terms: null; error: string };
const fail = (error: string): DiceParse => ({ terms: null, error });
const TERM = /^\s*([+\-−]?)\s*(?:@([a-z.]*)|(\d*)(?:(d)(\d*)(?:k([hl]?)(\d*))?)?)(?:\s*\[([^\]]*)\])?/i;
const SAY = 'Use dice (1d8), numbers, @DEX, + and -';
export function parseDice(text: string): DiceParse {
  if (text.length > DICE_LIMITS.length) return fail(`At most ${DICE_LIMITS.length} characters`);
  const terms: Term[] = [];
  let rest = text;
  let dice = 0;
  while (rest.trim()) {
    const match = TERM.exec(rest);
    const [whole, sign, ref, count, isDie, sides, keep, kept, label] = match ?? [''];
    if (!match || (ref === undefined && !count && !isDie)) return fail(SAY);
    if (terms.length === DICE_LIMITS.terms) return fail(`At most ${DICE_LIMITS.terms} terms`);
    const signed = sign === '-' || sign === '−' ? -1 : 1;
    const term: Term = { sign: signed };
    if (label !== undefined) {
      const name = label.trim();
      if (!name || name.length > DICE_LIMITS.label)
        return fail(`A label is 1 to ${DICE_LIMITS.label} characters, in [ ]`);
      term.label = name;
    }
    if (ref !== undefined) {
      if (!ref) return fail('Name what @ is, like @DEX');
      term.ref = ref.toUpperCase();
    } else if (isDie) {
      const n = count ? Number(count) : 1;
      const faces = Number(sides);
      if (!sides) return fail("Give the die's sides: 1d8");
      if (n < 1) return fail("A die's count is at least 1");
      if (faces < DICE_LIMITS.minSides || faces > DICE_LIMITS.maxSides)
        return fail(`Dice have ${DICE_LIMITS.minSides} to ${DICE_LIMITS.maxSides} sides`);
      dice += n;
      if (dice > DICE_LIMITS.dice) return fail(`At most ${DICE_LIMITS.dice} dice`);
      Object.assign(term, { count: n, sides: faces });
      if (keep !== undefined) {
        if (!keep) return fail('kh keeps the highest dice and kl the lowest, like 2d20kh1');
        term.keep = keep.toLowerCase() === 'h' ? 'kh' : 'kl';
        term.keep_count = kept ? Number(kept) : 1;
        if (term.keep_count < 1 || term.keep_count > n) return fail(`${n}d${faces} keeps 1 to ${n} of its dice`);
      }
    } else {
      if (Number(count) > DICE_LIMITS.constant) return fail(`Numbers go up to ${DICE_LIMITS.constant}`);
      term.value = Number(count);
    }
    terms.push(term);
    rest = rest.slice(whole.length);
    if (rest.trimStart().startsWith('[')) return fail('A label in [ ] needs its ]');
    if (rest && !/^[\s+\-−]/.test(rest)) return fail(SAY);
  }
  if (!dice) return fail('Roll at least one die');
  return { terms, error: null };
}
const termText = (term: Term) => {
  if (term.ref) return `@${term.ref}`;
  if (!term.sides) return String(term.value ?? 0);
  return `${term.count}d${term.sides}${term.keep ? `${term.keep}${term.keep_count ?? 1}` : ''}`;
};
/** "1d8 + 3d10 - 1"; a term's own text from `part` */
export function formatDice(terms: readonly Term[], part: (term: Term) => string = termText): string {
  return terms
    .map((term, i) => {
      if (i === 0) return term.sign < 0 ? `-${part(term)}` : part(term);
      return `${term.sign < 0 ? '-' : '+'} ${part(term)}`;
    })
    .join(' ');
}
/** The dice with one more of a kind: d8 on "2d8 + 1" is "3d8 + 1"; an expression that doesn't read gets it added */
export function addDie(text: string, sides: number): string {
  const parsed = parseDice(text);
  if (!text.trim() || !parsed.terms) return text.trim() ? `${text.trim()} + 1d${sides}` : `1d${sides}`;
  const terms = parsed.terms.map((term) => ({ ...term }));
  const same = terms.find((term) => term.sides === sides && term.sign > 0);
  if (same) same.count = (same.count ?? 0) + 1;
  else terms.push({ sign: 1, count: 1, sides });
  return formatDice(terms);
}
/** One 1d20 added, other dice beside it or not (a Guidance d4): what a roll's advantage or disadvantage rolls twice */
export function singleD20(terms: readonly Term[] | null): boolean {
  const d20s = (terms ?? []).filter((term) => term.sides === 20);
  return d20s.length === 1 && d20s[0].count === 1 && d20s[0].sign > 0 && !d20s[0].keep;
}
/**
 * "1d8 (4.5) + 3d10 (5.5, 5.5, 5.5) + 4 = 25": each die's average, the total rounded down as stat blocks do. A
 * keep rule or a reference has no average here: "4d6kh3 + @DEX: no average"
 */
export function averageLine(terms: readonly Term[]): string {
  if (terms.some((term) => term.keep || term.ref)) return `${formatDice(terms)}: no average with kh, kl or @`;
  let total = 0;
  const line = formatDice(terms, (term) => {
    if (!term.sides) {
      total += term.sign * (term.value ?? 0);
      return String(term.value ?? 0);
    }
    const each = (term.sides + 1) / 2;
    total += term.sign * each * (term.count ?? 0);
    return `${termText(term)} (${Array(term.count ?? 0)
      .fill(String(each))
      .join(', ')})`;
  });
  return `${line} = ${Math.floor(total)}`;
}
/** "1d8 (5) + 3d10 (2, 9, 7) + 3 DEX = 27"; dropped dice "1d20 (17, not 4) advantage" */
export function rollLine(roll: { terms: readonly Term[]; total: number }): string {
  const line = formatDice(roll.terms, (term) => {
    const label = term.label ? ` ${term.label}` : '';
    if (!term.sides) return `${term.value ?? 0}${label}`;
    const rolls = term.rolls ?? [];
    const dropped = term.dropped ?? [];
    const kept = rolls.filter((_, i) => !dropped.includes(i)).join(', ');
    const left = dropped.length ? `, not ${dropped.map((i) => rolls[i]).join(', ')}` : '';
    return `${termText({ ...term, keep: undefined })} (${kept}${left})${label}`;
  });
  return `${line} = ${roll.total}`;
}
