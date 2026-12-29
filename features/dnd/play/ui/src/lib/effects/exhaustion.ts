/** The most exhaustion a character can have; at it, the character dies */
export const MAX_EXHAUSTION = 6;

/** 2014's levels, each adding to the ones below it */
const LEVELS_2014: readonly string[] = [
  'Disadvantage on ability checks',
  'Speed halved',
  'Disadvantage on attack rolls and saving throws',
  'Hit point maximum halved',
  'Speed reduced to 0',
  'Death',
];

/**
 * What a level of exhaustion does in the edition: 2014's levels are cumulative, so each one up to it; 2024's are
 * a penalty that grows with the level. Then how it goes away, short of death. Empty at 0.
 */
export function exhaustionLines(level: number, edition: 2014 | 2024): string[] {
  if (level <= 0) return [];
  if (edition === 2014) {
    const levels = LEVELS_2014.slice(0, level);
    return level >= MAX_EXHAUSTION ? levels : [...levels, 'A long rest with food and drink removes one level'];
  }
  if (level >= MAX_EXHAUSTION) return ['Death'];
  return [`−${2 * level} to every d20 test`, `Speed reduced by ${5 * level} ft`, 'A long rest removes one level'];
}
