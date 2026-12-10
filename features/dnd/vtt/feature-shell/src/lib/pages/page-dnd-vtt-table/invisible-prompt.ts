import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

/**
 * Removing these effects takes the last Invisible off a monster only the DMs see (nobody plays it).
 * Making it invisible hid it (DndVttTableStore.addEffect), but removing that doesn't show it by itself: it
 * may be hidden for another reason too (docs/vtt/lld-dnd.md, "Hidden is not Invisible"), so the DM is asked.
 */
export function endsLastInvisible(
  token: VttToken<DndVttModels.Vtt.DndTokenData>,
  effectIds: readonly string[],
): boolean {
  if (DndVttModels.Vtt.visibilityOf(token) !== 'dms') return false;
  const invisible = (token.data.health?.effects ?? []).filter((e) => e.condition === 'invisible');
  return invisible.length > 0 && invisible.every((e) => effectIds.includes(e.id));
}
