import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Token = VttToken<DndVttModels.Vtt.DndTokenData>;
type Effect = DndVttModels.Vtt.VttEffectSchema;
type Card = DndVttModels.Vtt.VttCharacterCardSchema;
type Status = DndVttModels.Effects.EffectGroup;

/** What a play command changes: the token's character (the same in every scene), or the marker itself */
export function playTarget(token: Token): DndVttModels.Vtt.DndPlayTarget {
  const id = token.data.characterId;
  return id ? { character_id: id } : { token_id: token.id };
}

/** The character's details when they're loaded and its own (fresher), else what came with the token */
export function playHealth(token: Token, card: Card | null): DndVttModels.Vtt.VttTokenHealthSchema | null {
  return (card?.character_id === token.data.characterId ? card?.health : null) ?? token.data.health;
}

/**
 * Whether the viewer plays it (or is the DM): its numbers, damage and healing, any effect on it. The
 * server decides; this only picks what to offer
 */
export function canEditPlay(token: Token, gm: boolean, card: Card | null): boolean {
  if (gm) return true;
  if (token.data.kind === 'character') return card?.can_edit ?? token.canMove;
  return token.canMove && token.data.controllerCharacterId !== null;
}

/**
 * The token's character sheet, for whoever may see it: as its card says once loaded, else the DM and
 * whoever moves it. Null for a marker, or a sheet the viewer can't see
 */
export function sheetLink(token: Token, gm: boolean, card: Card | null): string[] | null {
  const allowed = card ? card.can_view_sheet : gm || token.canMove;
  if (!token.data.characterId || !allowed) return null;
  return DndCharacterModels.Characters.characterRoute({ id: token.data.characterId });
}

/** An effect the viewer may remove: any on what they play, else ones they added or their character cast */
export function canRemoveEffect(
  effect: Effect,
  canEdit: boolean,
  userId: string | null,
  mine: ReadonlySet<string>,
): boolean {
  const source = effect.source_character_id;
  return canEdit || effect.added_by === userId || (!!source && mine.has(source));
}

/** Every status, by kind: key ones, conditions, the timed, the rest; empty sections left out */
export function statusSections(effects: readonly Effect[]): { label: string; statuses: Status[] }[] {
  const statuses = DndVttModels.Effects.groupEffects(effects);
  const rest = statuses.filter((s) => !s.key);
  return [
    { label: 'Key', statuses: statuses.filter((s) => s.key) },
    { label: 'Conditions', statuses: rest.filter((s) => s.first.kind === 'condition') },
    { label: 'Timed', statuses: rest.filter((s) => s.first.kind !== 'condition' && s.timed) },
    { label: 'Other', statuses: rest.filter((s) => s.first.kind !== 'condition' && !s.timed) },
  ].filter((s) => s.statuses.length);
}
