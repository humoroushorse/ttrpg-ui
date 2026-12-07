import { fitRect, panBy, toScene, toScreen, VTT_ZOOM_MAX, VTT_ZOOM_MIN, wheelZoomFactor, zoomAround } from './camera';

describe('camera', () => {
  const camera = { x: 100, y: 50, scale: 2 };

  it('converts screen and scene points both ways', () => {
    expect(toScreen(camera, { x: 10, y: 10 })).toEqual({ x: 120, y: 70 });
    expect(toScene(camera, { x: 120, y: 70 })).toEqual({ x: 10, y: 10 });
  });

  it('zooms around the pointer, keeping the point under it', () => {
    const pointer = { x: 300, y: 200 };
    const under = toScene(camera, pointer);
    const zoomed = zoomAround(camera, pointer, 1.5);
    expect(zoomed.scale).toBe(3);
    expect(toScene(zoomed, pointer).x).toBeCloseTo(under.x);
    expect(toScene(zoomed, pointer).y).toBeCloseTo(under.y);
  });

  it('stops at 10% and 400%', () => {
    expect(zoomAround(camera, { x: 0, y: 0 }, 100).scale).toBe(VTT_ZOOM_MAX);
    expect(zoomAround(camera, { x: 0, y: 0 }, 0.001).scale).toBe(VTT_ZOOM_MIN);
  });

  it('pans', () => {
    expect(panBy(camera, -10, 5)).toEqual({ x: 90, y: 55, scale: 2 });
  });

  it('fits a scene centred, at no more than 100%', () => {
    const small = fitRect({ x: 0, y: 0, width: 100, height: 100 }, { width: 1000, height: 500 });
    expect(small).toEqual({ scale: 1, x: 450, y: 200 });
    const big = fitRect({ x: 10, y: 0, width: 4000, height: 2000 }, { width: 1000, height: 1000 }, 0);
    expect(big.scale).toBe(0.25);
    expect(toScreen(big, { x: 10, y: 0 })).toEqual({ x: 0, y: 250 });
  });

  it('zooms in on a wheel up and out on a wheel down', () => {
    expect(wheelZoomFactor(-100, 0, false)).toBeGreaterThan(1);
    expect(wheelZoomFactor(100, 0, false)).toBeLessThan(1);
    // a line of a mouse wheel counts as 16 px
    expect(wheelZoomFactor(1, 1, false)).toBeCloseTo(wheelZoomFactor(16, 0, false));
  });
});
