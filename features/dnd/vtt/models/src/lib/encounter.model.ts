import type { DndDisposition, DndTokenKind } from './vtt.model';

export type DndDeadlineAt = 'start' | 'end';

/** No combatant: at the start of the round */
export interface VttEffectDeadlineSchema {
  encounter_id: string;
  round: number;
  combatant_id: string | null;
  at: DndDeadlineAt;
}

/** A hidden combatant's token as players last saw it */
export interface VttCombatantLookSchema {
  kind: DndTokenKind;
  character_id: string | null;
  name: string;
  number: number | null;
  disposition: DndDisposition;
  image_url: string | null;
}

/** One d20, or two keeping the higher (advantage) or the lower (disadvantage) */
export type DndRollMode = 'normal' | 'advantage' | 'disadvantage';

export interface VttCombatantSchema {
  id: string;
  token_id: string;
  /** players only see characters' */
  initiative: number | null;
  rolled: boolean;
  /** the d20 */
  roll?: number;
  /** both d20s, on the event that rolled them with advantage or disadvantage (roll is the kept one) */
  dice?: number[];
  initiative_bonus?: number;
  reaction_used: boolean;
  /** on the DM layer */
  hidden: boolean;
  look?: VttCombatantLookSchema;
  /**
   * its token as players see it: for players following a fight from another scene (look is a hidden one's), and for
   * DMs while it's elsewhere
   */
  face?: VttCombatantLookSchema;
  /** its token went to another scene through a link: still in this fight, which spans both */
  elsewhere?: boolean;
  /** DMs, while elsewhere: that scene */
  token_scene_id?: string;
  /** may roll for it, mark its reaction and end its turn */
  can_act: boolean;
  /** the DM moved it to the tracker's Away section: turns skip it; back, it's asked for initiative again */
  moved_away?: boolean;
  /** this turn's, cleared at the start of its turn */
  action_used?: boolean;
  bonus_action_used?: boolean;
  /** feet moved this turn, and feet added to its speed (a Dash, the DM) */
  movement_used?: number;
  movement_extra?: number;
  /** walking speed in feet; absent while not known */
  speed?: number;
}

export interface VttEncounterSchema {
  id: string;
  scene_id: string;
  /** 0 while initiative is rolled */
  round: number;
  turn_combatant_id: string | null;
  /** sent back as `from` with turn.next and turn.previous */
  turn_seq: number | null;
  /** in order */
  combatants: VttCombatantSchema[];
}

export interface VttEncounterStartedPayload {
  encounter: VttEncounterSchema;
}
export interface VttEncounterUpdatedPayload {
  encounter_id: string;
  combatants: VttCombatantSchema[];
  removed: string[];
  /** absent when the order didn't change */
  order?: string[];
}
export interface VttEndedEffectSchema {
  character_id?: string;
  token_id?: string;
  effect_id: string;
  name: string;
}
export interface VttEncounterTurnedPayload {
  encounter_id: string;
  round: number;
  turn_combatant_id: string | null;
  turn_seq: number;
  /** turn.previous */
  back: boolean;
  reaction_cleared?: string;
  reaction_restored?: string;
  ended: VttEndedEffectSchema[];
}
export interface VttEncounterEndedPayload {
  encounter_id: string;
  rounds: number;
}
export interface VttCombatantDownPayload {
  combatant_id: string;
  token_id: string;
}

export interface DndTokenCombat {
  turn: boolean;
  reactionUsed: boolean;
}

/** combatant.update; left out is unchanged */
export interface DndCombatantChange {
  /** null: not rolled */
  initiative?: number | null;
  initiative_bonus?: number;
  reaction_used?: boolean;
  /** null: last */
  before_combatant_id?: string | null;
  /** DMs: into the tracker's Away section, or back (asked for initiative again) */
  moved_away?: boolean;
  action_used?: boolean;
  bonus_action_used?: boolean;
  /** feet; players for what they play */
  movement_used?: number;
  /** DMs: feet added to its speed this turn */
  movement_extra?: number;
}

/** As go_dnd's clock counts it (clock.go, roundsLeft); null for another fight's deadline */
export function roundsLeft(deadline: VttEffectDeadlineSchema, encounter: VttEncounterSchema | null): number | null {
  if (!encounter || deadline.encounter_id !== encounter.id) return null;
  const order = encounter.combatants.map((c) => c.id);
  const anchor = deadline.combatant_id === null ? -1 : order.indexOf(deadline.combatant_id);
  if (anchor < 0) return Math.max(deadline.round - encounter.round, 1);
  const current = encounter.turn_combatant_id === null ? -1 : order.indexOf(encounter.turn_combatant_id);
  const ahead = encounter.round === 0 || (current >= 0 && anchor > current);
  return Math.max(deadline.round - Math.max(encounter.round, 1) + (ahead ? 1 : 0), 1);
}
