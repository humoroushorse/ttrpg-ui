import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

/** A caster's slots, as the card and its play state have them */
export interface DndSlotsInHand {
  /** per level from the 1st */
  slots: readonly number[];
  used: readonly number[];
  pactSlots: number;
  pactSlotLevel: number;
  pactUsed: number;
}

/** Slots of a level left, and how many it has */
export function slotsLeft(
  hand: DndSlotsInHand,
  level: number,
  slot: DndVttModels.Spells.DndSlotKind,
): [number, number] {
  if (slot === 'pact') return [Math.max(hand.pactSlots - hand.pactUsed, 0), hand.pactSlots];
  const have = hand.slots[level - 1] ?? 0;
  return [Math.max(have - (hand.used[level - 1] ?? 0), 0), have];
}

/** The levels a spell can be cast at: from its own up to the highest the caster has a slot of; with none, all 9 */
export function castLevels(hand: DndSlotsInHand, spellLevel: number): number[] {
  const highest = Math.max(
    hand.slots.reduce((top, n, i) => (n > 0 ? i + 1 : top), 0),
    hand.pactSlots > 0 ? hand.pactSlotLevel : 0,
  );
  const top = highest >= spellLevel ? highest : 9;
  const out: number[] = [];
  for (let level = spellLevel; level <= top; level++) out.push(level);
  return out;
}

/** What a cast starts with: the lowest level with a slot free, a pact slot at its level, else the spell's own */
export function defaultCast(
  hand: DndSlotsInHand,
  spellLevel: number,
): { level: number; slot: DndVttModels.Spells.DndSlotKind } {
  for (const level of castLevels(hand, spellLevel)) {
    if (slotsLeft(hand, level, 'slot')[0] > 0) return { level, slot: 'slot' };
    if (hand.pactSlots > 0 && level === hand.pactSlotLevel && slotsLeft(hand, level, 'pact')[0] > 0)
      return { level, slot: 'pact' };
  }
  const pactOnly = hand.pactSlots > 0 && !hand.slots.some((n) => n > 0) && hand.pactSlotLevel >= spellLevel;
  return pactOnly ? { level: hand.pactSlotLevel, slot: 'pact' } : { level: spellLevel, slot: 'slot' };
}
