import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Data = DndVttModels.Vtt.DndTokenData;
type Encounter = DndVttModels.Vtt.VttEncounterSchema;
type Combatant = DndVttModels.Vtt.VttCombatantSchema;

export const ENCOUNTER_EVENTS = new Set([
  'encounter.started',
  'encounter.updated',
  'encounter.turned',
  'encounter.ended',
]);

/** The fight after one of its events; unchanged for another fight's */
export function applyEncounterEvent(encounter: Encounter | null, name: string, payload: unknown): Encounter | null {
  if (name === 'encounter.started') return (payload as DndVttModels.Vtt.VttEncounterStartedPayload).encounter;
  const id = (payload as { encounter_id?: string }).encounter_id;
  if (!encounter || id !== encounter.id) return encounter;
  switch (name) {
    case 'encounter.updated':
      return updated(encounter, payload as DndVttModels.Vtt.VttEncounterUpdatedPayload);
    case 'encounter.turned':
      return turned(encounter, payload as DndVttModels.Vtt.VttEncounterTurnedPayload);
    case 'encounter.ended':
      return null;
  }
  return encounter;
}

function updated(encounter: Encounter, change: DndVttModels.Vtt.VttEncounterUpdatedPayload): Encounter {
  const removed = new Set(change.removed);
  const changed = new Map(change.combatants.map((c) => [c.id, c]));
  let combatants = encounter.combatants.filter((c) => !removed.has(c.id)).map((c) => changed.get(c.id) ?? c);
  for (const c of change.combatants) if (!combatants.some((x) => x.id === c.id)) combatants.push(c);
  if (change.order) {
    const place = new Map(change.order.map((id, i) => [id, i]));
    const last = change.order.length;
    combatants = combatants.sort((a, b) => (place.get(a.id) ?? last) - (place.get(b.id) ?? last));
  }
  const turn = encounter.turn_combatant_id;
  return { ...encounter, combatants, turn_combatant_id: turn !== null && removed.has(turn) ? null : turn };
}

function turned(encounter: Encounter, turn: DndVttModels.Vtt.VttEncounterTurnedPayload): Encounter {
  // a hidden combatant's look is frozen at what players last saw
  const reaction = (c: Combatant): Combatant => {
    if (c.look) return c;
    if (c.id === turn.reaction_cleared) return { ...c, reaction_used: false };
    if (c.id === turn.reaction_restored) return { ...c, reaction_used: true };
    return c;
  };
  return {
    ...encounter,
    round: turn.round,
    turn_combatant_id: turn.turn_combatant_id,
    turn_seq: turn.turn_seq,
    combatants: encounter.combatants.map(reaction),
  };
}

// keyed by the server's token, so a token keeps its identity (and the canvas skips it) until either changes
const shown = new WeakMap<VttToken<Data>, VttToken<Data>>();

/** The tokens with each combatant's `combat` filled in */
export function withCombat(
  tokens: ReadonlyMap<string, VttToken<Data>>,
  encounter: Encounter | null,
): ReadonlyMap<string, VttToken<Data>> {
  if (!encounter) return tokens;
  let out: Map<string, VttToken<Data>> | null = null;
  for (const c of encounter.combatants) {
    const token = tokens.get(c.token_id);
    if (!token) continue;
    const turn = c.id === encounter.turn_combatant_id;
    let next = shown.get(token);
    if (next?.data.combat?.turn !== turn || next.data.combat.reactionUsed !== c.reaction_used) {
      next = { ...token, data: { ...token.data, combat: { turn, reactionUsed: c.reaction_used } } };
      shown.set(token, next);
    }
    out ??= new Map(tokens);
    out.set(token.id, next);
  }
  return out ?? tokens;
}

/** "Bless ended on Kira. Shield ended." */
export function endedNotice(
  ended: readonly DndVttModels.Vtt.VttEndedEffectSchema[],
  tokens: ReadonlyMap<string, VttToken<Data>>,
): string | null {
  if (!ended.length) return null;
  const nameOf = (e: DndVttModels.Vtt.VttEndedEffectSchema) => {
    if (e.token_id) return tokens.get(e.token_id)?.name || null;
    for (const t of tokens.values()) if (t.data.characterId === e.character_id) return t.name || null;
    return null;
  };
  return ended
    .map((e) => {
      const on = nameOf(e);
      return on ? `${e.name} ended on ${on}.` : `${e.name} ended.`;
    })
    .join(' ');
}

/** "Kira rolled 17 and 4 for initiative and kept 17": a roll with advantage or disadvantage shows both dice */
export function diceNotice(name: string, payload: unknown, tokens: ReadonlyMap<string, VttToken<Data>>): string | null {
  if (name !== 'encounter.updated') return null;
  const { combatants } = payload as DndVttModels.Vtt.VttEncounterUpdatedPayload;
  const lines = (combatants ?? [])
    .filter((c) => c.dice?.length === 2 && c.roll !== undefined)
    .map((c) => {
      const who = tokens.get(c.token_id)?.name || 'It';
      const [first, second] = c.dice ?? [];
      return `${who} rolled ${first} and ${second} for initiative and kept ${c.roll}.`;
    });
  return lines.length ? lines.join(' ') : null;
}

/** A player's fights on other scenes, after one of their events: started joins them, ended leaves them */
export function followFight(fights: readonly Encounter[], name: string, payload: unknown): Encounter[] {
  if (name === 'encounter.started') {
    const started = applyEncounterEvent(null, name, payload);
    return started ? [...fights.filter((f) => f.id !== started.id), started] : [...fights];
  }
  if (name === 'encounter.ended') {
    const id = (payload as { encounter_id?: string }).encounter_id;
    return fights.filter((f) => f.id !== id);
  }
  // left the fight: the server stops sending it
  return fights
    .map((fight) => applyEncounterEvent(fight, name, payload) ?? fight)
    .filter((fight) => fight.combatants.some((c) => c.can_act));
}
