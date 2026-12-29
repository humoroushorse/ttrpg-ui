import { VttEffectSchema } from './vtt-effect-fields.model';

type Effect = VttEffectSchema;

/**
 * One status on a token: the effects that are the same status, from several sources (Poisoned by a spell
 * and a trap, Bless from two clerics). Each is still its own effect, removed on its own.
 */
export interface EffectGroup {
  /** a condition's code; a spell's or custom effect's kind and name, whatever its case */
  id: string;
  /** the first in the order given: its name, kind, condition and polarity stand for the group */
  first: Effect;
  effects: Effect[];
  /** any of them is key */
  key: boolean;
  /** any of them has a duration */
  timed: boolean;
}

/** What makes two effects the same status */
export function statusId(effect: Effect): string {
  return effect.condition ? `condition:${effect.condition}` : `${effect.kind}:${effect.name.trim().toLowerCase()}`;
}

/** The effects as statuses, in the order each first appears */
export function groupEffects(effects: readonly Effect[]): EffectGroup[] {
  const groups = new Map<string, EffectGroup>();
  for (const effect of effects) {
    const id = statusId(effect);
    const group = groups.get(id);
    if (group) {
      group.effects.push(effect);
      group.key ||= !!effect.key;
      group.timed ||= !!effect.duration;
    } else {
      groups.set(id, { id, first: effect, effects: [effect], key: !!effect.key, timed: !!effect.duration });
    }
  }
  return [...groups.values()];
}

/** "Poisoned", or "Poisoned (2 sources)" */
export function statusName(group: EffectGroup): string {
  const count = group.effects.length;
  return count > 1 ? `${group.first.name} (${count} sources)` : group.first.name;
}
