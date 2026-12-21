import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
type Term = DndVttModels.Dice.VttDiceTermSchema;
/**
 * Dice expressions as the server reads them (go_dnd `internal/dice`): terms joined by + or -, a space with no sign
 * a +, a die with no count one. The server checks again and rolls; this is for the panel's buttons, Average and
 * the field's message.
 */
export const DICE_LIMITS = { length: 200, terms: 10, dice: 100, minSides: 2, maxSides: 100, constant: 1000 };
export const STANDARD_DICE = [4, 6, 8, 10, 12, 20, 100] as const;
export type DiceParse = { terms: Term[]; error: null } | { terms: null; error: string };
const fail = (error: string): DiceParse => ({ terms: null, error });
const TERM = /^\s*([+\-−]?)\s*(\d*)(?:(d)(\d*))?/i;
export function parseDice(text: string): DiceParse {
  if (text.length > DICE_LIMITS.length) return fail(`At most ${DICE_LIMITS.length} characters`);
  const terms: Term[] = [];
  let rest = text;
  let dice = 0;
  while (rest.trim()) {
    const match = TERM.exec(rest);
    const [whole, sign, count, isDie, sides] = match ?? [''];
    if (!match || (!count && !isDie)) return fail('Use dice (1d8), numbers, + and -');
    if (terms.length === DICE_LIMITS.terms) return fail(`At most ${DICE_LIMITS.terms} terms`);
    const signed = sign === '-' || sign === '−' ? -1 : 1;
    if (isDie) {
      const n = count ? Number(count) : 1;
      const faces = Number(sides);
      if (!sides) return fail("Give the die's sides: 1d8");
      if (n < 1) return fail("A die's count is at least 1");
      if (faces < DICE_LIMITS.minSides || faces > DICE_LIMITS.maxSides)
        return fail(`Dice have ${DICE_LIMITS.minSides} to ${DICE_LIMITS.maxSides} sides`);
      dice += n;
      if (dice > DICE_LIMITS.dice) return fail(`At most ${DICE_LIMITS.dice} dice`);
      terms.push({ sign: signed, count: n, sides: faces });
    } else {
      if (Number(count) > DICE_LIMITS.constant) return fail(`Numbers go up to ${DICE_LIMITS.constant}`);
      terms.push({ sign: signed, value: Number(count) });
    }
    rest = rest.slice(whole.length);
    if (rest && !/^[\s+\-−]/.test(rest)) return fail('Use dice (1d8), numbers, + and -');
  }
  if (!dice) return fail('Roll at least one die');
  return { terms, error: null };
}
const termText = (term: Term) => (term.sides ? `${term.count}d${term.sides}` : String(term.value ?? 0));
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
/** One d20 added, with numbers at most: what advantage and disadvantage apply to */
export function singleD20(terms: readonly Term[] | null): boolean {
  const dice = (terms ?? []).filter((term) => term.sides);
  return dice.length === 1 && dice[0].count === 1 && dice[0].sides === 20 && dice[0].sign > 0;
}
/** "1d8 (4.5) + 3d10 (5.5, 5.5, 5.5) + 4 = 25": each die's average, the total rounded down as stat blocks do */
export function averageLine(terms: readonly Term[]): string {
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
/** "1d8 (5) + 3d10 (2, 9, 7) + 4 = 27"; a d20 with advantage "1d20 (17, not 4)" */
export function rollLine(roll: DndVttModels.Dice.VttDiceRollSchema): string {
  const line = formatDice(roll.terms, (term) => {
    if (!term.sides) return String(term.value ?? 0);
    const rolls = term.rolls ?? [];
    if (term.kept !== undefined && rolls.length === 2)
      return `${termText(term)} (${rolls[term.kept]}, not ${rolls[1 - term.kept]})`;
    return `${termText(term)} (${rolls.join(', ')})`;
  });
  return `${line} = ${roll.total}`;
}
