import { Cell, isVttError, VTT_MAX_GROUP_MOVE, VttCommand, VttToken, VttTokenMove } from '@ttrpg-ui/shared/vtt/models';
import { newId, sameCell } from '@ttrpg-ui/shared/vtt/util';

/** A move shown before the server confirmed it */
export interface VttPendingMove {
  cell: Cell;
  /** which of this tab's moves of the token it is; only the newest counts */
  ticket: number;
  /** the event's seq once the server answered; the move is dropped when the stream reaches it */
  seq: number | null;
}

type Pending = ReadonlyMap<string, VttPendingMove>;

/** The moves worth sending: tokens on the scene that the viewer may move, each going somewhere new */
export function movesToSend(
  tokens: ReadonlyMap<string, VttToken<unknown>>,
  moves: readonly VttTokenMove[],
): VttTokenMove[] {
  return moves.filter((move) => {
    const token = tokens.get(move.tokenId);
    return !!token?.canMove && !sameCell(token.cell, move.cell);
  });
}

/** One token is token.move; several are one tokens.move, all of them or none */
export function moveCommand(sceneId: string, moves: readonly VttTokenMove[]): VttCommand {
  const commandId = newId();
  return moves.length === 1
    ? { type: 'token.move', commandId, sceneId, tokenId: moves[0].tokenId, cell: moves[0].cell, path: moves[0].path }
    : { type: 'tokens.move', commandId, sceneId, moves: [...moves] };
}

export function tooManyToMove(moves: readonly VttTokenMove[]): string | null {
  return moves.length > VTT_MAX_GROUP_MOVE ? `Move at most ${VTT_MAX_GROUP_MOVE} tokens at once.` : null;
}

/** Shown at once, under one ticket */
export function startMoves(pending: Pending, moves: readonly VttTokenMove[], ticket: number): Pending {
  const next = new Map(pending);
  for (const move of moves) next.set(move.tokenId, { cell: move.cell, ticket, seq: null });
  return next;
}

/**
 * The server took them: each waits for the stream to reach `seq` (dropped now when it already has, or
 * nothing changed). A newer move of a token, on its way, is left alone.
 */
export function answeredMoves(
  pending: Pending,
  ids: readonly string[],
  ticket: number,
  seq: number | null,
  streamSeq: number,
): Pending {
  const next = new Map(pending);
  for (const id of ids) {
    const move = next.get(id);
    if (move?.ticket !== ticket) continue;
    if (seq === null || seq <= streamSeq) next.delete(id);
    else next.set(id, { ...move, seq });
  }
  return next;
}

/** The server refused them: back where the server has them, unless a newer move is on its way */
export function failedMoves(pending: Pending, ids: readonly string[], ticket: number): Pending {
  const next = new Map(pending);
  for (const id of ids) if (next.get(id)?.ticket === ticket) next.delete(id);
  return next;
}

/** Network failures and an overloaded or restarting server are worth another try; the rest aren't */
export function retryable(error: unknown): boolean {
  return (
    !isVttError(error) || error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504
  );
}

/** `names`: the tokens' names in the order sent; a group's error names its token by place ("moves[2]: ...") */
export function moveError(error: unknown, names: readonly string[]): string {
  if (!isVttError(error) || error.status === 0 || error.status >= 500)
    return "The move didn't reach the table. Try again.";
  if (names.length > 1) {
    const place = /^moves\[(\d+)\]\S*:\s*/.exec(error.message);
    const name = place ? names[Number(place[1])] || 'one of them' : 'one of them';
    const reason = place ? error.message.slice(place[0].length) : error.message;
    if (error.status === 404) return `None of them moved: ${name} is no longer on this scene.`;
    if (error.status === 403) return `None of them moved: you can't move ${name}.`;
    if (!reason) return `None of them moved: ${name} can't go there.`;
    return place ? `None of them moved. ${name}: ${reason}` : `None of them moved: ${reason}`;
  }
  if (error.status === 404) return 'That token is no longer on this scene.';
  return error.message || "That token can't go there.";
}
