import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { cellsOf, cellId } from '@ttrpg-ui/shared/vtt/util';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { dndSide } from './dnd-vtt.system';

type Data = DndVttModels.Vtt.DndTokenData;
type Token = VttToken<Data>;
type Area = DndVttModels.Areas.VttAreaSchema;
type Mark = DndVttModels.Casts.DndCastMark;
type Side = DndVttModels.Casts.DndCastSide;

const EPS = 1e-6;

/** The whole cells a token covers ("x,y") */
export function footprint(token: Token): string[] {
  const cells: string[] = [];
  const { x: left, y: top } = token.cell;
  for (let y = Math.floor(top + EPS); y < top + token.sizeCells - EPS; y++) {
    for (let x = Math.floor(left + EPS); x < left + token.sizeCells - EPS; x++) cells.push(cellId(x, y));
  }
  return cells;
}

/**
 * Whose side a token in a cast area is on, as its caster sees it: the other side's are enemies, its own allies,
 * neutral ones neutral. A neutral caster's are all enemies; with no caster, all neutral.
 */
export function castSide(caster: Token | null, token: Token): Side {
  if (!caster) return 'neutral';
  const ours = dndSide(caster);
  if (!ours) return 'enemy';
  const theirs = dndSide(token);
  if (!theirs) return 'neutral';
  return theirs === ours ? 'ally' : 'enemy';
}

/**
 * The tokens a cast would mark, on `cells` ("x,y"), from `caster` (null: none), leaving out whom it excludes: what the
 * ghost on the cursor shows before it's put down
 */
export function ghostMarks(
  tokens: ReadonlyMap<string, Token>,
  cells: ReadonlySet<string>,
  caster: Token | null,
  excludes: readonly DndVttModels.Areas.DndCastExclude[],
): { token: Token; side: Side }[] {
  const out: { token: Token; side: Side }[] = [];
  for (const token of tokens.values()) {
    if (!footprint(token).some((cell) => cells.has(cell))) continue;
    if (caster && token.id === caster.id && excludes.includes('caster')) continue;
    const side = castSide(caster, token);
    // "creatures you choose": the caster leaves its allies out
    if (side === 'ally' && excludes.includes('chosen_creatures')) continue;
    out.push({ token, side });
  }
  return out;
}

/** The token a spell area was cast from: its token, or its caster character's on this scene */
function casterOf(area: Area, tokens: ReadonlyMap<string, Token>): Token | null {
  if (area.caster_token_id) return tokens.get(area.caster_token_id) ?? null;
  if (!area.caster_character_id) return null;
  for (const token of tokens.values()) if (token.data.characterId === area.caster_character_id) return token;
  return null;
}

/** Each token's marks from the spell areas that are on: who's in them, and on which side */
export function castMarks(tokens: ReadonlyMap<string, Token>, areas: readonly Area[]): Map<string, Mark[]> {
  const marks = new Map<string, Mark[]>();
  for (const area of areas) {
    if (area.kind !== 'spell' || !area.active) continue;
    const cells = cellsOf(area.cells);
    const caster = casterOf(area, tokens);
    const excludes = area.shape?.excludes ?? [];
    const name = caster?.name ? `${area.spell_name ?? area.name} (${caster.name})` : (area.spell_name ?? area.name);
    for (const { token, side } of ghostMarks(tokens, cells, caster, excludes)) {
      marks.set(token.id, [...(marks.get(token.id) ?? []), { areaId: area.id, area: name, side }]);
    }
  }
  return marks;
}

// keyed by the token drawn before, so an unchanged token keeps its identity (and the canvas skips it)
const shown = new WeakMap<Token, { key: string; token: Token }>();

/** The tokens with their cast marks filled in */
export function withCastMarks(tokens: ReadonlyMap<string, Token>, areas: readonly Area[]): ReadonlyMap<string, Token> {
  if (!areas.some((a) => a.kind === 'spell')) return tokens;
  const marks = castMarks(tokens, areas);
  if (!marks.size) return tokens;
  const out = new Map(tokens);
  for (const [tokenId, list] of marks) {
    const token = tokens.get(tokenId);
    if (!token) continue;
    const key = list.map((m) => `${m.areaId}:${m.side}:${m.area}`).join('|');
    let next = shown.get(token);
    if (next?.key !== key) {
      next = { key, token: { ...token, data: { ...token.data, casts: list } } };
      shown.set(token, next);
    }
    out.set(tokenId, next.token);
  }
  return out;
}
