import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Token = VttToken<DndVttModels.Vtt.DndTokenData>;
type Combatant = DndVttModels.Vtt.VttCombatantSchema;

/** A combatant as this viewer sees it: its token, or for one gone hidden, its look */
export interface CombatantFace {
  name: string;
  imageUrl: string | null;
}

export function combatantFace(combatant: Combatant, tokens: ReadonlyMap<string, Token>): CombatantFace {
  const token = tokens.get(combatant.token_id);
  if (token) return { name: token.name, imageUrl: token.imageUrl };
  const look = combatant.look ?? combatant.face;
  if (!look) return { name: '', imageUrl: null };
  const name = look.name.trim();
  const numbered = look.number === null ? name : name ? `${name} #${look.number}` : `#${look.number}`;
  return { name: numbered, imageUrl: look.image_url };
}

/** "3 rounds left, ends at the start of Kira's turn" */
export function deadlineText(
  deadline: DndVttModels.Vtt.VttEffectDeadlineSchema,
  encounter: DndVttModels.Vtt.VttEncounterSchema | null,
  tokens: ReadonlyMap<string, Token>,
): string | null {
  const left = DndVttModels.Vtt.roundsLeft(deadline, encounter);
  if (left === null || !encounter) return null;
  const rounds = `${left} ${left === 1 ? 'round' : 'rounds'} left`;
  const anchor = encounter.combatants.find((c) => c.id === deadline.combatant_id);
  const name = anchor ? combatantFace(anchor, tokens).name : '';
  if (!name) return rounds;
  return `${rounds}, ends at the ${deadline.at} of ${name}'s turn`;
}
