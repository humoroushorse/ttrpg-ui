import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { footprint } from './dnd-vtt-cast-marks';

type Token = VttToken<DndVttModels.Vtt.DndTokenData>;

/**
 * Who shares a space with whom (docs/vtt/lld-dnd.md, "Scene links"): tokens whose footprints overlap, as this viewer
 * sees them, after a jump through a link or a drop. A cue not to end a turn there, no rule. Tiny creatures may share a
 * space, so a Tiny token neither gets the mark nor gives it.
 */
export function sharedSpaces(tokens: ReadonlyMap<string, Token>): Map<string, string[]> {
  const byCell = new Map<string, Token[]>();
  for (const token of tokens.values()) {
    if (token.sizeCells < 1) continue;
    for (const cell of footprint(token)) byCell.set(cell, [...(byCell.get(cell) ?? []), token]);
  }
  const sharing = new Map<string, Set<Token>>();
  for (const here of byCell.values()) {
    if (here.length < 2) continue;
    for (const token of here) {
      const others = sharing.get(token.id) ?? new Set<Token>();
      for (const other of here) if (other !== token) others.add(other);
      sharing.set(token.id, others);
    }
  }
  const out = new Map<string, string[]>();
  for (const [tokenId, others] of sharing) out.set(tokenId, [...others].map((t) => t.name || 'a token').sort());
  return out;
}

// keyed by the token drawn before, so an unchanged token keeps its identity (and the canvas skips it)
const shown = new WeakMap<Token, { key: string; token: Token }>();

/** The tokens with whom each shares a space filled in */
export function withSharedSpaces(tokens: ReadonlyMap<string, Token>): ReadonlyMap<string, Token> {
  const sharing = sharedSpaces(tokens);
  if (!sharing.size) return tokens;
  const out = new Map(tokens);
  for (const [tokenId, names] of sharing) {
    const token = tokens.get(tokenId);
    if (!token) continue;
    const key = names.join('|');
    let next = shown.get(token);
    if (next?.key !== key) {
      next = { key, token: { ...token, data: { ...token.data, sharing: names } } };
      shown.set(token, next);
    }
    out.set(tokenId, next.token);
  }
  return out;
}
