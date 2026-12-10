import { VttSelectMode } from '@ttrpg-ui/shared/vtt/models';

/** The selection with only the ids still on the scene; the same array when none went */
export function keepSelected(ids: readonly string[], tokens: ReadonlyMap<string, unknown>): readonly string[] {
  const kept = ids.filter((id) => tokens.has(id));
  return kept.length === ids.length ? ids : kept;
}

/** The selection after a pick of ids */
export function pick(selected: readonly string[], ids: readonly string[], mode: VttSelectMode): readonly string[] {
  if (mode === 'replace') return [...new Set(ids)];
  if (mode === 'add') return [...new Set([...selected, ...ids])];
  const flipped = new Set(selected);
  for (const id of ids) {
    if (!flipped.delete(id)) flipped.add(id);
  }
  return [...flipped];
}
