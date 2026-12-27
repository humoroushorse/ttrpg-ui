/**
 * What changes a character's sheet rolls right now (GET /characters/{id}/roll-situation): its effects' bonuses, its
 * conditions' advantage, disadvantage and failed saves, its exhaustion. The server says what each does and whether
 * the viewer may skip it. A roll's use and skip name the keys. The sheet lists the same rows on each stat.
 */
export interface RollBonus {
  /** effect:<effect id>, always:<spell id>, feature:<slug>, exhaustion */
  key: string;
  label: string;
  /** "1d4"; "-1d4" takes away */
  die?: string;
  amount?: number;
  /** attack, damage, saving_throw[:ability], ability_check[:ability or skill] */
  on: string[];
  apply: 'always' | 'offered';
  /** the effect ends after the roll that uses it */
  once?: boolean;
  effect_id?: string;
  /** from an Always on switch (key always:<spell id>), not an effect */
  always_on?: boolean;
  harmful: boolean;
  /** the viewer may leave it off a roll */
  skippable: boolean;
}

export interface RollModeSource {
  /** condition:<code>, condition:<code>:fail, exhaustion */
  key: string;
  /** Poisoned; "Incapacitated (from Paralyzed)" for one a condition implies */
  label: string;
  /** fail: the save fails without a roll (Paralyzed) */
  mode: 'advantage' | 'disadvantage' | 'fail';
  on: string[];
  offered?: boolean;
  /** it depends on what the sheet can't see (Frightened): anyone may skip it */
  situational?: boolean;
  harmful: boolean;
  skippable: boolean;
}

/** an Always on switch: a cantrip of the character's that changes rolls or attacks (Guidance, True Strike) */
export interface AlwaysOnSwitch {
  spell_id: string;
  name: string;
  on: boolean;
}
export interface RollSituation {
  bonuses: RollBonus[];
  modes: RollModeSource[];
  /** an older API leaves it out */
  always_on?: AlwaysOnSwitch[];
}

const ABILITY_NAMES: Record<string, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

/** one roll target as the strip says it: "attacks", "Wisdom saves", "Stealth checks" */
function targetText(target: string): string {
  const [kind, which] = target.split(':');
  const name = which
    ? (ABILITY_NAMES[which] ??
      which
        .split('_')
        .map((w) => (w === 'of' ? w : w.charAt(0).toUpperCase() + w.slice(1)))
        .join(' '))
    : '';
  switch (kind) {
    case 'attack':
      return 'attacks';
    case 'damage':
      return 'damage';
    case 'saving_throw':
      return name ? `${name} saves` : 'saves';
    case 'ability_check':
      return name ? `${name} checks` : 'checks';
    default:
      return target;
  }
}

/** "attacks and saves", "attacks, checks and saves" */
export function rollTargetsText(on: readonly string[]): string {
  const parts = [...new Set(on.filter((t) => !t.includes('.')).map(targetText))];
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** what a bonus does: "+1d4 to attacks and saves", "-1d4 to attacks and saves" */
export function bonusText(bonus: RollBonus): string {
  const amount = bonus.die
    ? bonus.die.startsWith('-')
      ? `−${bonus.die.slice(1)}`
      : `+${bonus.die}`
    : `${(bonus.amount ?? 0) < 0 ? '−' : '+'}${Math.abs(bonus.amount ?? 0)}`;
  return `${amount} to ${rollTargetsText(bonus.on)}`;
}

/** what a mode does: "Disadvantage on attacks and checks", "Fails Strength saves and Dexterity saves" */
export function modeText(mode: RollModeSource): string {
  if (mode.mode === 'fail') return `Fails ${rollTargetsText(mode.on)}`;
  return `${mode.mode === 'advantage' ? 'Advantage' : 'Disadvantage'} on ${rollTargetsText(mode.on)}`;
}
