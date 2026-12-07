import { Cell } from '@ttrpg-ui/shared/vtt/models';
import { VttToolContext } from '../canvas-api';

/**
 * Shows the route through waypoints on the preview layer, priced by the game: highlighted cells, a
 * line between the footprints' middles, "30 ft". `size` is the footprint at each end: a token's, or
 * the grid's `measureSize` (0, a point).
 */
export function previewRoute(ctx: VttToolContext, waypoints: Cell[], size: number): void {
  const scene = ctx.scene();
  const geometry = ctx.geometry();
  if (!scene || !geometry) return;
  const route = geometry.route(waypoints);
  const last = waypoints[waypoints.length - 1];
  // a bigger token highlights where it lands; a measure, every cell on the way
  const highlight = route.kind !== 'steps' ? [] : size > 1 ? geometry.footprint(last, size) : route.cells;
  const line = waypoints.map((w) => geometry.centerOf(scene, w, size));
  ctx.preview.show(route, highlight, line, ctx.system.label(ctx.system.distance(route, scene), scene));
}
