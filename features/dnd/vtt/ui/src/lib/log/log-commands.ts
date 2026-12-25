import { DICE_REFS, parseDice, singleD20, STANDARD_DICE } from '@ttrpg-ui/features/dnd/sheet/ui';

/** What a line typed in the log's box does: a message, or a command */
export type LogLine =
  | { kind: 'message'; body: string }
  /** the server reads the rest (adv, dis, # what it's for); the dice are checked here first */
  | { kind: 'roll'; expression: string }
  | { kind: 'error'; error: string };

/** One suggestion under the box: what goes in, and a line on what it does */
export interface LogSuggestion {
  insert: string;
  hint: string;
}

/** The suggestions for the word being typed, which starts at `from` */
export interface LogSuggestions {
  from: number;
  items: LogSuggestion[];
}

interface LogCommand {
  /** "/r", "/roll" */
  names: readonly string[];
  /** how it's typed, for the errors and its suggestion */
  usage: string;
  hint: string;
  read(rest: string): LogLine;
  /** what fits as the next word of the rest */
  suggest?(word: string): LogSuggestion[];
}

const MODE_WORDS = ['adv', 'advantage', 'dis', 'disadvantage'];
const MAX_SUGGESTIONS = 8;

/** the dice of a roll line, without its purpose (after #) and its adv or dis */
function rollDice(rest: string): string {
  const dice = rest.split('#')[0];
  let depth = 0;
  return dice
    .split(/\s+/)
    .filter((word) => {
      const mode = depth === 0 && MODE_WORDS.includes(word.toLowerCase());
      depth += (word.match(/\[/g) ?? []).length - (word.match(/\]/g) ?? []).length;
      return word && !mode;
    })
    .join(' ');
}

function rollSuggestions(word: string): LogSuggestion[] {
  if (word.startsWith('@')) {
    const name = word.slice(1).toUpperCase();
    return DICE_REFS.filter((r) => r.ref.startsWith(name)).map((r) => ({
      insert: `@${r.ref}`,
      hint: `Your character's ${r.hint.toLowerCase()}`,
    }));
  }
  const die = /^(\d*)d(\d*)$/i.exec(word);
  if (die) {
    const count = die[1] || '1';
    const sides = STANDARD_DICE.filter((s) => String(s).startsWith(die[2]));
    const dice = sides.map((s) => ({
      insert: `${count}d${s}`,
      hint: `${count} ${s}-sided ${count === '1' ? 'die' : 'dice'}`,
    }));
    if (die[2] && STANDARD_DICE.some((s) => String(s) === die[2])) {
      dice.push(
        { insert: `${count}d${die[2]}kh1`, hint: 'Keep the highest one' },
        { insert: `${count}d${die[2]}kl1`, hint: 'Keep the lowest one' },
      );
    }
    return dice;
  }
  const options: LogSuggestion[] = [
    { insert: 'adv', hint: 'Advantage: roll the d20 twice, keep the higher' },
    { insert: 'dis', hint: 'Disadvantage: roll the d20 twice, keep the lower' },
    { insert: '@', hint: "Your character's numbers: @DEX, @PB" },
    { insert: '[', hint: 'Name a term: 1d4[Guidance]' },
    { insert: '#', hint: "What it's for: # Stealth" },
  ];
  return options.filter((o) => o.insert.startsWith(word.toLowerCase()));
}

/** More commands go here (/w, /me); each reads the rest of the line and suggests its words */
const COMMANDS: readonly LogCommand[] = [
  {
    names: ['/r', '/roll'],
    usage: '/r 1d20 + 5',
    hint: 'Roll dice: /r 1d20 + @DEX adv # Stealth',
    read(rest) {
      const dice = rollDice(rest);
      if (!dice) return { kind: 'error', error: 'Roll what? Like /r 1d20 + 5' };
      const parsed = parseDice(dice);
      if (parsed.error) return { kind: 'error', error: parsed.error };
      // adv right after a d20 is that d20's; anywhere else it's the roll's, for its one d20
      const words = rest.split('#')[0].split(/\s+/).filter(Boolean);
      let free = '';
      for (let i = 0; i < words.length; i++) {
        const mode = words[i].toLowerCase();
        if (!MODE_WORDS.includes(mode)) continue;
        const after = /^[+\-−]?1?d20(\[[^\]]*\])?$/i.test(words[i - 1] ?? '');
        if (after) continue;
        if (free && free !== mode.slice(0, 3))
          return { kind: 'error', error: 'Advantage and disadvantage cancel out: pick one' };
        free = mode.slice(0, 3);
      }
      if (free && !singleD20(parsed.terms))
        return {
          kind: 'error',
          error: "adv needs a d20; with several, put it right after the one it's for: /r 1d20 adv + 1d20",
        };
      return { kind: 'roll', expression: rest.trim() };
    },
    suggest: rollSuggestions,
  },
];

/** A line as the box reads it: text is a message; a slash starts a command */
export function readLogLine(text: string): LogLine {
  const line = text.trim();
  if (!line.startsWith('/')) return { kind: 'message', body: line };
  const [name, ...words] = line.split(/\s+/);
  const command = COMMANDS.find((c) => c.names.includes(name.toLowerCase()));
  if (!command) {
    const known = COMMANDS.map((c) => c.usage).join(', ');
    return { kind: 'error', error: `There's no ${name} command. Try ${known}` };
  }
  return command.read(words.join(' '));
}

/** What fits where the caret is, at the end of a line that starts with a slash; nothing after # or in a label */
export function logSuggestions(text: string): LogSuggestions {
  const none = { from: text.length, items: [] };
  if (!text.startsWith('/') || text.includes('#') || text.includes('\n')) return none;
  const space = text.search(/\s/);
  if (space < 0) {
    const items = COMMANDS.filter((c) => c.names.some((n) => n.startsWith(text.toLowerCase()))).map((c) => ({
      insert: `${c.names[0]} `,
      hint: c.hint,
    }));
    return { from: 0, items: items.slice(0, MAX_SUGGESTIONS) };
  }
  const command = COMMANDS.find((c) => c.names.includes(text.slice(0, space).toLowerCase()));
  const from = text.search(/\S*$/);
  const word = text.slice(from);
  const opened = (text.match(/\[/g) ?? []).length > (text.match(/\]/g) ?? []).length;
  if (!command?.suggest || opened) return none;
  return { from, items: command.suggest(word).slice(0, MAX_SUGGESTIONS) };
}

/** The line with a suggestion in place of the word being typed */
export function applySuggestion(text: string, suggestions: LogSuggestions, item: LogSuggestion): string {
  const joins = /[@[\s]$/.test(item.insert) ? '' : ' ';
  return text.slice(0, suggestions.from) + item.insert + joins;
}
