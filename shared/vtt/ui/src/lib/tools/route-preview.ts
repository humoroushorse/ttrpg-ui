import { Cell, VttToken, VttTokenMove } from '@ttrpg-ui/shared/vtt/models';
import {
  cellId,
  findPath,
  measureView,
  rectFootprint,
  routeView,
  routeNote,
  routeWarnings,
  shapeRules,
  VttMeasureView,
  VttPathMap,
} from '@ttrpg-ui/shared/vtt/util';
import { VttToolContext } from '../canvas-api';

/**
 * Shows the route through waypoints on the preview layer, priced by the game (`routeView`). `size` is the footprint
 * at each end: a token's, or the grid's `measureSize`. `terrain`: difficult terrain costs more.
 */
export function previewRoute(ctx: VttToolContext, waypoints: Cell[], size: number, terrain = true): void {
  const scene = ctx.scene();
  const geometry = ctx.geometry();
  if (!scene || !geometry) return;
  show(ctx, routeView({ scene, geometry, system: ctx.system, terrain: ctx.terrain() }, waypoints, size, terrain));
}

/**
 * A dragged token's path to `to` (its top-left) through `stops`, with `map` (what's in its way; null off the grid):
 * smart (`dragPath`), the cheapest way round, falling back to straight when there's none; straight, as it's dragged,
 * what it runs into lit red. The steps past the movement it has left this turn (`movementLeft`) are lit red too.
 * Nothing is refused here: the drop moves it either way, and the game may refuse it. The path's squares (its top-left
 * at each step, the start first), or null off the grid
 */
export function previewDrag(
  ctx: VttToolContext,
  token: VttToken,
  to: Cell,
  map: VttPathMap | null,
  stops: readonly Cell[] = [],
): Cell[] | null {
  const scene = ctx.scene();
  const geometry = ctx.geometry();
  if (!scene || !geometry) return null;
  if (!map) {
    previewRoute(ctx, [token.cell, ...stops, to], token.sizeCells);
    return null;
  }
  const from = { x: Math.round(token.cell.x), y: Math.round(token.cell.y) };
  const measureCtx = {
    scene,
    geometry,
    system: ctx.system,
    terrain: ctx.terrain(),
    rules: shapeRules(ctx.measure.settings(), ctx.system),
  };
  const left = ctx.movementLeft(token.id);
  if (ctx.dragPath() === 'smart') {
    const points = [from, ...stops, to];
    let via: Cell[] = [from];
    for (let i = 1; i < points.length && via.length; i++) {
      const leg = findPath(map, points[i - 1], points[i], i === points.length - 1);
      via = leg.length ? via.concat(leg.slice(1)) : [];
    }
    if (via.length) {
      const note = routeNote(map, via, map.size);
      const path = {
        kind: 'path' as const,
        from,
        to,
        via,
        size: map.size,
        ...(stops.length ? { stops: [...stops] } : {}),
        ...(note ? { note } : {}),
      };
      show(ctx, pastSpeed(ctx, measureView(measureCtx, path, { squares: true, outline: false }), left));
      return via;
    }
  }
  const view = routeView(measureCtx, [from, ...stops, to], token.sizeCells, true);
  const cells = view.route.kind === 'steps' ? view.route.cells : [];
  const found = routeWarnings(map, cells, map.size);
  const note = routeNote(map, cells, map.size);
  const label = [view.label, found?.warning, note].filter(Boolean).join('; ');
  show(ctx, pastSpeed(ctx, found ? { ...view, blocked: found.blocked, label } : { ...view, label }, left));
  return cells.length ? cells.map((cell) => ({ ...cell })) : null;
}

/** The steps past `left` (the movement this turn) lit red, and the label saying how far past */
function pastSpeed(ctx: VttToolContext, view: VttMeasureView, left: number | null): VttMeasureView {
  const scene = ctx.scene();
  if (left === null || !scene || view.route.kind !== 'steps' || !ctx.system.stepCosts) return view;
  const costs = ctx.system.stepCosts(view.route, scene);
  const total = costs.reduce((sum, cost) => sum + cost, 0);
  if (total <= left) return view;
  let spent = 0;
  const past: Cell[] = [];
  costs.forEach((cost, i) => {
    spent += cost;
    if (spent > left) past.push(view.route.kind === 'steps' ? view.route.cells[i + 1] : { x: 0, y: 0 });
  });
  const over = ctx.system.label(total - Math.max(left, 0), scene);
  return { ...view, blocked: [...(view.blocked ?? []), ...past], label: `${view.label}; ${over} past your speed` };
}

/**
 * Several tokens dragged together: the first one's path, and each one's end lit red, with a cross, where it would
 * end in another creature's space (`map` has every token but the group's). Nothing is refused
 */
export function previewGroup(
  ctx: VttToolContext,
  lead: VttToken,
  moves: readonly VttTokenMove[],
  sizes: ReadonlyMap<string, number>,
  map: VttPathMap,
): void {
  const scene = ctx.scene();
  const geometry = ctx.geometry();
  if (!scene || !geometry || !moves.length) return;
  const view = routeView(
    { scene, geometry, system: ctx.system, terrain: ctx.terrain() },
    [lead.cell, moves[0].cell],
    lead.sizeCells,
    true,
  );
  const blocked: Cell[] = [];
  const endsOn = new Set<string>();
  for (const move of moves) {
    for (const cell of rectFootprint(move.cell, sizes.get(move.tokenId) ?? 1)) {
      const key = cellId(cell.x, cell.y);
      const holder = map.holders.get(key);
      if (!holder) continue;
      blocked.push(cell);
      endsOn.add(holder.name || 'a creature');
    }
  }
  if (!blocked.length) {
    show(ctx, view);
    return;
  }
  show(ctx, { ...view, blocked, label: `${view.label}; ends on ${[...endsOn].join(', ')}` });
}

function show(ctx: VttToolContext, view: VttMeasureView): void {
  ctx.preview.show(view.route, view.highlight, view.line, view.label, view);
}
