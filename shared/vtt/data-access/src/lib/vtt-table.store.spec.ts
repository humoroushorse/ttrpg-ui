import { TestBed } from '@angular/core/testing';
import { Observable, Subject } from 'rxjs';
import {
  VTT_TRANSPORT,
  VttCommand,
  VttCommandResult,
  VttEvent,
  VttScene,
  VttSystemFeed,
  VttTableLoad,
  VttToken,
  VttTransport,
} from '@ttrpg-ui/shared/vtt/models';
import { VTT_FRAME } from './frame';
import { VttTableStore } from './vtt-table.store';

class FakeTransport implements VttTransport {
  loads: { sceneId: string | null; minSeq: number; reply: Subject<VttTableLoad> }[] = [];
  streams: { afterSeq: number; feed: Subject<VttEvent> }[] = [];
  sent: { command: VttCommand; reply: Subject<VttCommandResult> }[] = [];
  // cold, like HttpClient and EventSource: each subscription is a new request
  load(_tableId: string, sceneId: string | null, minSeq: number): Observable<VttTableLoad> {
    return new Observable((subscriber) => {
      const reply = new Subject<VttTableLoad>();
      this.loads.push({ sceneId, minSeq, reply });
      return reply.subscribe(subscriber);
    });
  }
  events(_tableId: string, afterSeq: number): Observable<VttEvent> {
    return new Observable((subscriber) => {
      const feed = new Subject<VttEvent>();
      this.streams.push({ afterSeq, feed });
      return feed.subscribe(subscriber);
    });
  }
  send(_tableId: string, command: VttCommand): Observable<VttCommandResult> {
    return new Observable((subscriber) => {
      const reply = new Subject<VttCommandResult>();
      this.sent.push({ command, reply });
      return reply.subscribe(subscriber);
    });
  }
  get stream() {
    const last = this.streams.at(-1);
    if (!last) throw new Error('no stream');
    return last.feed;
  }
}

const scene: VttScene = {
  id: 's1',
  name: 'Tavern',
  background: [],
  gridType: 'square',
  widthCells: 20,
  heightCells: 15,
  cellPx: 70,
  gridOffset: { x: 0, y: 0 },
  gridDistance: 5,
  gridUnits: 'ft',
  gridColor: '#000000',
  gridOpacity: 0.25,
};

const token = (id: string, x = 0, y = 0, extra: Partial<VttToken> = {}): VttToken => ({
  id,
  sceneId: 's1',
  name: id,
  imageUrl: null,
  cell: { x, y },
  sizeCells: 1,
  layer: 'tokens',
  canMove: true,
  data: null,
  ...extra,
});

const table = (seq: number, tokens: VttToken[], extra: Partial<VttTableLoad> = {}): VttTableLoad => ({
  userId: 'me',
  role: 'player',
  activeSceneId: null,
  scene,
  tokens,
  seq,
  ...extra,
});

const event = (seq: number | null, body: Record<string, unknown>): VttEvent =>
  ({ seq, sceneId: 's1', actorId: 'someone', ...body }) as VttEvent;

function setup() {
  const transport = new FakeTransport();
  TestBed.configureTestingModule({
    providers: [
      VttTableStore,
      { provide: VTT_TRANSPORT, useValue: transport },
      // apply events at once instead of on the next frame
      {
        provide: VTT_FRAME,
        useValue: (callback: () => void) => {
          callback();
          return () => undefined;
        },
      },
    ],
  });
  const store = TestBed.inject(VttTableStore);
  return { store, transport };
}

function opened(tokens = [token('a', 1, 1)], extra: Partial<VttTableLoad> = {}) {
  const { store, transport } = setup();
  store.open('c1');
  transport.loads[0].reply.next(table(10, tokens, extra));
  return { store, transport };
}

describe('VttTableStore', () => {
  afterEach(() => vi.useRealTimers());

  it('loads, then streams from the seq of the load', () => {
    const { store, transport } = opened();
    expect(store.status()).toBe('ready');
    expect(store.tokens().get('a')?.cell).toEqual({ x: 1, y: 1 });
    expect(transport.streams.map((s) => s.afterSeq)).toEqual([10]);
    expect(store.live()).toBe(true);
  });

  it('applies the stream in order and skips what it has already seen', () => {
    const { store, transport } = opened();
    transport.stream.next(event(11, { type: 'token.moved', tokenId: 'a', cell: { x: 4, y: 4 } }));
    transport.stream.next(event(9, { type: 'token.moved', tokenId: 'a', cell: { x: 0, y: 0 } }));
    transport.stream.next(event(11, { type: 'token.moved', tokenId: 'a', cell: { x: 0, y: 0 } }));
    expect(store.tokens().get('a')?.cell).toEqual({ x: 4, y: 4 });
    expect(store.seq()).toBe(11);
  });

  it('keeps untouched tokens as the same objects', () => {
    const { store, transport } = opened([token('a'), token('b')]);
    const untouched = store.tokens().get('b');
    transport.stream.next(event(11, { type: 'token.moved', tokenId: 'a', cell: { x: 4, y: 4 } }));
    expect(store.tokens().get('b')).toBe(untouched);
  });

  it('adds, updates and removes tokens of its scene only', () => {
    const { store, transport } = opened();
    transport.stream.next(event(11, { type: 'token.added', token: token('b', 2, 2) }));
    transport.stream.next(event(12, { type: 'token.added', token: token('x', 2, 2, { sceneId: 's2' }) }));
    transport.stream.next(event(13, { type: 'token.removed', tokenId: 'a' }));
    expect([...store.tokens().keys()]).toEqual(['b']);
  });

  it('shows a move at once, and the stream catching up does not jump it back', () => {
    const { store, transport } = opened();
    store.moveToken('a', { x: 3, y: 3 });
    store.moveToken('a', { x: 5, y: 5 });
    expect(store.tokens().get('a')?.cell).toEqual({ x: 5, y: 5 });
    // the first move's echo arrives before the second is answered
    transport.stream.next(event(11, { type: 'token.moved', tokenId: 'a', cell: { x: 3, y: 3 } }));
    transport.sent[0].reply.next({ seq: 11 });
    expect(store.tokens().get('a')?.cell).toEqual({ x: 5, y: 5 });
    transport.sent[1].reply.next({ seq: 12 });
    expect(store.moves().size).toBe(1);
    transport.stream.next(event(12, { type: 'token.moved', tokenId: 'a', cell: { x: 5, y: 5 } }));
    expect(store.moves().size).toBe(0);
    expect(store.tokens().get('a')?.cell).toEqual({ x: 5, y: 5 });
  });

  it('puts a refused move back and says why', () => {
    const { store, transport } = opened();
    store.moveToken('a', { x: 3, y: 3 });
    transport.sent[0].reply.error({ status: 403, message: "You can't move that token" });
    expect(store.tokens().get('a')?.cell).toEqual({ x: 1, y: 1 });
    expect(store.notice()?.text).toBe("You can't move that token");
  });

  it("sends a drag's path, and leaves a refusal with the game's own reason to the game", () => {
    const { store, transport } = opened();
    const path = [
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ];
    store.moveTokens([{ tokenId: 'a', cell: { x: 3, y: 3 }, path }]);
    expect(transport.sent[0].command).toMatchObject({ type: 'token.move', tokenId: 'a', path });
    transport.sent[0].reply.error({ status: 409, message: 'It has 5 ft left', code: 'PAST_SPEED' });
    expect(store.tokens().get('a')?.cell).toEqual({ x: 1, y: 1 });
    expect(store.notice()).toBeNull();
    expect(store.refusedMove()).toMatchObject({ moves: [{ tokenId: 'a', path }], error: { code: 'PAST_SPEED' } });
  });

  it('retries a move that never got an answer, with the same command id', () => {
    vi.useFakeTimers();
    const { store, transport } = opened();
    store.moveToken('a', { x: 3, y: 3 });
    transport.sent[0].reply.error({ status: 0, message: 'offline' });
    vi.advanceTimersByTime(500);
    expect(transport.sent).toHaveLength(2);
    expect(transport.sent[1].command).toEqual(transport.sent[0].command);
  });

  it("doesn't move a token it may not move", () => {
    const { store, transport } = opened([token('a', 1, 1, { canMove: false })]);
    store.moveToken('a', { x: 3, y: 3 });
    expect(transport.sent).toHaveLength(0);
  });
  it('moves several as one command, leaving out those it may not move', () => {
    const { store, transport } = opened([token('a', 1, 1), token('b', 2, 1), token('c', 3, 1, { canMove: false })]);
    store.moveTokens([
      { tokenId: 'a', cell: { x: 1, y: 2 } },
      { tokenId: 'b', cell: { x: 2, y: 2 } },
      { tokenId: 'c', cell: { x: 3, y: 2 } },
    ]);
    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0].command).toMatchObject({
      type: 'tokens.move',
      moves: [
        { tokenId: 'a', cell: { x: 1, y: 2 } },
        { tokenId: 'b', cell: { x: 2, y: 2 } },
      ],
    });
    expect(store.tokens().get('b')?.cell).toEqual({ x: 2, y: 2 });
    expect(store.tokens().get('c')?.cell).toEqual({ x: 3, y: 1 });
  });
  it('sends one token of a group as token.move', () => {
    const { store, transport } = opened([token('a', 1, 1), token('c', 3, 1, { canMove: false })]);
    store.moveTokens([
      { tokenId: 'a', cell: { x: 1, y: 2 } },
      { tokenId: 'c', cell: { x: 3, y: 2 } },
    ]);
    expect(transport.sent[0].command).toMatchObject({ type: 'token.move', tokenId: 'a' });
  });
  it('puts every token of a refused group move back, and says none moved', () => {
    const { store, transport } = opened([token('a', 1, 1), token('b', 2, 1)]);
    store.moveTokens([
      { tokenId: 'a', cell: { x: 1, y: 2 } },
      { tokenId: 'b', cell: { x: 2, y: 2 } },
    ]);
    transport.sent[0].reply.error({ status: 422, message: 'moves[1]: y must be between 0 and 14' });
    expect(store.tokens().get('a')?.cell).toEqual({ x: 1, y: 1 });
    expect(store.tokens().get('b')?.cell).toEqual({ x: 2, y: 1 });
    expect(store.notice()?.text).toBe('None of them moved. b: y must be between 0 and 14');
  });
  it("says why a group move was refused when the server doesn't name a token", () => {
    const { store, transport } = opened([token('a', 1, 1), token('b', 2, 1)]);
    store.moveTokens([
      { tokenId: 'a', cell: { x: 1, y: 2 } },
      { tokenId: 'b', cell: { x: 2, y: 2 } },
    ]);
    transport.sent[0].reply.error({ status: 422, message: 'type must be one of ping, token.move' });
    expect(store.notice()?.text).toBe('None of them moved: type must be one of ping, token.move');
  });
  it('refuses more than 50 at once, and says so', () => {
    const many = Array.from({ length: 51 }, (_, i) => token(`t${i}`, i % 20, Math.floor(i / 20)));
    const { store, transport } = opened(many);
    store.moveTokens(many.map((t) => ({ tokenId: t.id, cell: { x: t.cell.x, y: t.cell.y + 1 } })));
    expect(transport.sent).toHaveLength(0);
    expect(store.moves().size).toBe(0);
    expect(store.notice()?.text).toBe('Move at most 50 tokens at once.');
  });

  it('follows the scene players are sent to', () => {
    const { store, transport } = opened();
    transport.stream.next(event(11, { type: 'scene.activated', sceneId: null, activeSceneId: 's2' }));
    expect(transport.loads).toHaveLength(2);
    expect(transport.loads[1].sceneId).toBeNull();
    expect(store.status()).toBe('ready');
  });

  it('keeps a GM on the scene they opened', () => {
    const { store, transport } = setup();
    store.open('c1', 's1');
    transport.loads[0].reply.next(table(10, [], { role: 'gm' }));
    transport.stream.next(event(11, { type: 'scene.activated', sceneId: null, activeSceneId: 's2' }));
    expect(transport.loads).toHaveLength(1);
    expect(store.activeSceneId()).toBe('s2');
  });

  it('loads its scene again when that scene is reset, not when another is', () => {
    const { store, transport } = opened();
    transport.stream.next(event(11, { type: 'scene.reset', sceneId: 's2' }));
    expect(transport.loads).toHaveLength(1);
    transport.stream.next(event(12, { type: 'scene.reset' }));
    expect(transport.loads).toHaveLength(2);
    expect(store.notice()?.text).toBe('The scene was reset.');
    transport.loads[1].reply.next(table(12, [token('a', 5, 5)]));
    expect(store.tokens().get('a')?.cell).toEqual({ x: 5, y: 5 });
    expect(transport.streams.map((s) => s.afterSeq)).toEqual([10, 12]);
  });

  it('keeps track of who a GM moved where, until everyone is brought together', () => {
    const { store, transport } = opened([], { role: 'gm', memberScenes: [{ userId: 'u2', sceneId: 's2' }] });
    expect([...store.memberScenes()]).toEqual([['u2', 's2']]);
    transport.stream.next(event(11, { type: 'member.moved', sceneId: null, userId: 'u3', toSceneId: 's3' }));
    transport.stream.next(event(12, { type: 'member.moved', sceneId: null, userId: 'u2', toSceneId: null }));
    expect([...store.memberScenes()]).toEqual([['u3', 's3']]);
    expect(transport.loads).toHaveLength(1);
    store.showScene('s1'); // a GM preparing a scene doesn't follow scene.activated
    transport.loads[1].reply.next(table(12, [], { role: 'gm', memberScenes: [{ userId: 'u3', sceneId: 's3' }] }));
    transport.stream.next(event(13, { type: 'scene.activated', sceneId: null, activeSceneId: 's1' }));
    expect(store.memberScenes().size).toBe(0);
  });

  it('asks for a state no older than what it has applied', () => {
    const { transport } = opened();
    expect(transport.loads[0].minSeq).toBe(0);
    transport.stream.next(event(11, { type: 'token.moved', tokenId: 'a', cell: { x: 4, y: 4 } }));
    // the reset's own seq, so a replica that's behind can't answer from before it
    transport.stream.next(event(12, { type: 'scene.reset' }));
    expect(transport.loads[1].minSeq).toBe(12);
  });

  it('loads again and reconnects from the new seq on a reload', () => {
    const { transport } = opened();
    transport.stream.next(event(null, { type: 'reload', reason: 'missed events' }));
    transport.loads[1].reply.next(table(40, []));
    expect(transport.streams.map((s) => s.afterSeq)).toEqual([10, 40]);
  });

  it('loads again after a wait when the stream gives up', () => {
    vi.useFakeTimers();
    const { store, transport } = opened();
    transport.stream.error({ status: 0, message: 'closed' });
    expect(store.live()).toBe(false);
    expect(transport.loads).toHaveLength(1);
    vi.advanceTimersByTime(2000);
    expect(transport.loads).toHaveLength(2);
  });

  it('ends when the table is gone', () => {
    const { store, transport } = setup();
    store.open('c1');
    transport.loads[0].reply.error({ status: 404, message: 'Campaign not found' });
    expect(store.status()).toBe('gone');
  });

  it('draws its own ping at once and skips the echo', () => {
    const { store, transport } = opened();
    store.ping({ x: 2.5, y: 3.5 });
    expect(store.pings().map((p) => p.own)).toEqual([true]);
    transport.stream.next(event(null, { type: 'ping', actorId: 'me', at: { x: 2.5, y: 3.5 } }));
    transport.stream.next(event(null, { type: 'ping', actorId: 'them', at: { x: 1, y: 1 } }));
    expect(store.pings().map((p) => p.actorId)).toEqual(['me', 'them']);
  });

  it("passes the game's state and events on, in order", () => {
    const { store, transport } = setup();
    const feed: VttSystemFeed[] = [];
    store.systemFeed.subscribe((f) => feed.push(f));
    store.open('c1');
    transport.loads[0].reply.next({ ...table(10, []), system: { round: 1 } });
    transport.stream.next(event(11, { type: 'system', name: 'initiative.changed', payload: { round: 2 } }));
    expect(feed.map((f) => f.type)).toEqual(['load', 'system']);
    expect(feed[0]).toMatchObject({ seq: 10, system: { round: 1 } });
  });
});
