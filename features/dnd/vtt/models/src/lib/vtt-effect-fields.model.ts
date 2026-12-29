import type { DndDeadlineAt, VttEffectDeadlineSchema } from './encounter.model';
import type { DndCondition } from './vtt-token.model';

export type DndEffectKind = 'condition' | 'spell' | 'custom';
export type DndPolarity = 'good' | 'bad' | 'neutral';
/** Who sees an effect: everyone; the character's player (a marker's controller) and the DMs; the DMs */
export type DndEffectVisibility = 'all' | 'owner' | 'dms';
export type DndDurationUnit = 'rounds' | 'minutes' | 'hours' | 'days';
export const DND_DURATION_UNITS: readonly DndDurationUnit[] = ['rounds', 'minutes', 'hours', 'days'];

/**
 * An effect's short label on its tile, until spells have symbols (a condition shows its icon instead):
 * "Faerie Fire" → FF, "Bless" → Bl
 */
export function effectLabel(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  const word = words[0] ?? '?';
  return word.charAt(0).toUpperCase() + word.charAt(1).toLowerCase();
}

/** A condition, a spell's effect, a curse: anything the table tracks on a character or a marker */
export interface VttEffectSchema {
  id: string;
  name: string;
  kind: DndEffectKind;
  /** a condition's code */
  condition?: DndCondition;
  polarity: DndPolarity;
  /** shown first on the token */
  key?: boolean;
  /** held up by its source's concentration */
  concentration?: boolean;
  source_character_id?: string;
  /** a spell effect's catalog spell: its effect atoms change the bearer's rolls (Bless), and what it had picked */
  spell_id?: string;
  choice?: string;
  /** what the source gives (class:bard:bardic-inspiration): the bearer rolls its die */
  feature?: string;
  duration?: { amount: number; unit: DndDurationUnit };
  deadline?: VttEffectDeadlineSchema;
  visibility: DndEffectVisibility;
  added_by: string;
  added_at: string;
}

/** What a play command changes: a character (the same in every scene), or a marker on the scene */
export type DndPlayTarget = { character_id: string } | { token_id: string };

/** effect.add's effect */
export interface DndEffectFields {
  effect_kind: DndEffectKind;
  /** a condition's code */
  condition?: DndCondition;
  /** a spell's or a custom effect's */
  name?: string;
  polarity: DndPolarity;
  key: boolean;
  concentration: boolean;
  /** the caster */
  source_character_id: string | null;
  /** a spell effect's catalog spell, so its rules apply (Bless's 1d4); left out, it only shows */
  spell_id?: string | null;
  /** what the spell's rules ask to pick (Guidance 2024: a skill code) */
  choice?: string;
  feature?: string;
  duration_amount: number | null;
  duration_unit: DndDurationUnit;
  visibility: DndEffectVisibility;
  ends_at?: DndDeadlineAt;
  ends_on_combatant_id?: string;
}
