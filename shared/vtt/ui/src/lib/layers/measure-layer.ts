import { Container } from 'pixi.js';
import {
  VTT_DEFAULT_VIEW_SETTINGS,
  VttMeasure,
  VttMeasureSettings,
  VttScene,
  VttSharedMeasure,
} from '@ttrpg-ui/shared/vtt/models';
import { measureView, shapeRules, VttCamera } from '@ttrpg-ui/shared/vtt/util';
import { VTT_LAYER_Z, VttCanvasContext, VttLayer, VttMeasureHandle } from '../canvas-api';
import { VttPreviewLayer } from './preview-layer';

/**
 * The viewer's own measure and the ones others show everyone, drawn as a preview is but on a layer of their own: a
 * sticky one stays while a token's drag previews its path. Others' are in the theme's info color, their name on the
 * label. Redrawn when a measure, how shapes show, the scene's grid or the terrain changes.
 */
export class VttMeasureLayer implements VttLayer, VttMeasureHandle {
  private readonly own: VttPreviewLayer;
  private measure: VttMeasure | null = null;
  private readonly others = new Map<string, { drawing: VttPreviewLayer; measure: VttSharedMeasure }>();
  private shared: readonly VttSharedMeasure[] = [];
  private current: VttMeasureSettings = VTT_DEFAULT_VIEW_SETTINGS.measure;
  private sceneId: string | null = null;
  private world: Container | null = null;
  private camera: VttCamera | null = null;

  constructor(private readonly ctx: VttCanvasContext) {
    this.own = new VttPreviewLayer(ctx, VTT_LAYER_Z.measure);
  }

  attach(world: Container): void {
    this.world = world;
    this.own.attach(world);
  }

  setView(camera: VttCamera): void {
    this.camera = camera;
    this.own.setView(camera);
    for (const { drawing } of this.others.values()) drawing.setView(camera);
  }

  setScene(scene: VttScene | null): void {
    // another scene: the measure was on the last one
    if (scene?.id !== this.sceneId) this.measure = null;
    this.sceneId = scene?.id ?? null;
    this.redraw();
  }

  settings(): VttMeasureSettings {
    return this.current;
  }

  setSettings(settings: VttMeasureSettings): void {
    if (settings === this.current) return;
    const old = this.current;
    const redraw =
      settings.squares !== old.squares ||
      settings.outline !== old.outline ||
      settings.cover !== old.cover ||
      settings.origin !== old.origin;
    this.current = settings;
    if (redraw) this.redraw();
  }

  show(measure: VttMeasure | null): void {
    if (measure === this.measure) return;
    this.measure = measure;
    this.draw(this.own, measure);
  }

  /** Others' measures on this scene, one a person */
  setShared(measures: readonly VttSharedMeasure[]): void {
    if (measures === this.shared) return;
    this.shared = measures;
    const kept = new Set(measures.map((m) => m.userId));
    for (const [userId, { drawing }] of this.others) {
      if (kept.has(userId)) continue;
      // clear asks for a frame; destroying alone would leave it on screen until something else drew one
      drawing.clear();
      drawing.destroy();
      this.others.delete(userId);
    }
    for (const measure of measures) {
      const other = this.others.get(measure.userId);
      if (other?.measure === measure) continue;
      const drawing = other?.drawing ?? this.drawingFor();
      this.others.set(measure.userId, { drawing, measure });
      this.draw(drawing, measure, measure.name);
    }
  }

  /** the terrain changed: a terrain measure prices it */
  terrainChanged(): void {
    if (this.measure?.kind === 'terrain' || this.shared.some((m) => m.kind === 'terrain')) this.redraw();
  }

  destroy(): void {
    this.own.destroy();
    for (const { drawing } of this.others.values()) drawing.destroy();
    this.others.clear();
  }

  private drawingFor(): VttPreviewLayer {
    const drawing = new VttPreviewLayer(this.ctx, VTT_LAYER_Z.measure, this.ctx.theme.info);
    if (this.world) drawing.attach(this.world);
    if (this.camera) drawing.setView(this.camera);
    return drawing;
  }

  private redraw(): void {
    this.draw(this.own, this.measure);
    for (const { drawing, measure } of this.others.values()) this.draw(drawing, measure, measure.name);
  }

  /** whose: another person's, named on the label */
  private draw(drawing: VttPreviewLayer, measure: VttMeasure | null, whose?: string): void {
    const scene = this.ctx.scene();
    const geometry = this.ctx.geometry();
    if (!measure || !scene || !geometry) {
      drawing.clear();
      return;
    }
    const { system } = this.ctx;
    const rules = shapeRules(this.current, system);
    const view = measureView({ scene, geometry, system, terrain: this.ctx.terrain(), rules }, measure, this.current);
    const label = whose ? `${whose}: ${view.label}` : view.label;
    drawing.show(view.route, view.highlight, view.line, label, view);
  }
}
