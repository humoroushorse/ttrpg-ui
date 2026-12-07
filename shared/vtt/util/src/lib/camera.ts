import { VttPoint, VttRect } from '@ttrpg-ui/shared/vtt/models';

/** Where the scene is on screen: screen = scene pixels × scale + (x, y), in CSS pixels */
export interface VttCamera {
  x: number;
  y: number;
  scale: number;
}

export const VTT_ZOOM_MIN = 0.1;
export const VTT_ZOOM_MAX = 4;

export function toScene(camera: VttCamera, screen: VttPoint): VttPoint {
  return { x: (screen.x - camera.x) / camera.scale, y: (screen.y - camera.y) / camera.scale };
}

export function toScreen(camera: VttCamera, point: VttPoint): VttPoint {
  return { x: point.x * camera.scale + camera.x, y: point.y * camera.scale + camera.y };
}

export function clampZoom(scale: number): number {
  return Math.min(Math.max(scale, VTT_ZOOM_MIN), VTT_ZOOM_MAX);
}

/** Zoom by `factor`, keeping the scene point under `screen` where it is */
export function zoomAround(camera: VttCamera, screen: VttPoint, factor: number): VttCamera {
  const scale = clampZoom(camera.scale * factor);
  const ratio = scale / camera.scale;
  return { scale, x: screen.x - (screen.x - camera.x) * ratio, y: screen.y - (screen.y - camera.y) * ratio };
}

export function panBy(camera: VttCamera, dx: number, dy: number): VttCamera {
  return { ...camera, x: camera.x + dx, y: camera.y + dy };
}

/** The camera that shows `rect` whole and centred in a view, with a margin, at no more than 100% */
export function fitRect(rect: VttRect, view: { width: number; height: number }, margin = 0.05): VttCamera {
  if (rect.width <= 0 || rect.height <= 0 || view.width <= 0 || view.height <= 0) {
    return { x: 0, y: 0, scale: 1 };
  }
  const fit = Math.min(view.width / rect.width, view.height / rect.height) * (1 - 2 * margin);
  const scale = clampZoom(Math.min(fit, 1));
  return {
    scale,
    x: (view.width - rect.width * scale) / 2 - rect.x * scale,
    y: (view.height - rect.height * scale) / 2 - rect.y * scale,
  };
}

/** How much a wheel event zooms. Trackpad pinches arrive as wheel events with ctrlKey and small deltas */
export function wheelZoomFactor(deltaY: number, deltaMode: number, ctrlKey: boolean): number {
  // deltaMode 1 is lines, 2 pages
  const deltaPx = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1);
  return Math.exp(-deltaPx * (ctrlKey ? 0.01 : 0.0015));
}
