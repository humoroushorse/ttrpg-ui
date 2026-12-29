import { Application, BitmapFont, Container, Renderer } from 'pixi.js';
import {
  Cell,
  VttArea,
  VttAreaMode,
  VttCellRun,
  VttCellsPen,
  VttBadgeView,
  VttContextMenu,
  VttDragPath,
  VttDrop,
  VttMeasure,
  VttMeasureSettings,
  VttPing,
  VttPoint,
  VttProfile,
  VttRect,
  VttScene,
  VttSharedMeasure,
  VttSize,
  VttSystem,
  VttToken,
  VttToolId,
} from '@ttrpg-ui/shared/vtt/models';
import {
  cellsOf,
  fitRect,
  geometryOf,
  panBy,
  toScene,
  VttCamera,
  VttGridGeometry,
  zoomAround,
} from '@ttrpg-ui/shared/vtt/util';
import {
  VttCanvasContext,
  VttLayer,
  VttLayerFactory,
  VttToolContext,
  VttToolEmit,
  VttToolFactory,
  VttToolHandler,
  VttToolPointer,
} from '../canvas-api';
import { VttAreaLayer } from '../layers/area-layer';
import { VttGridLayer } from '../layers/grid-layer';
import { VttMapLayer } from '../layers/map-layer';
import { VttMeasureLayer } from '../layers/measure-layer';
import { VttPingLayer } from '../layers/ping-layer';
import { VttPreviewLayer } from '../layers/preview-layer';
import { VttTokenArt, VttTokensLayer } from '../layers/token-layer';
import { areasTool } from '../tools/areas.tool';
import { cellsDrawTool } from '../tools/cells-draw.tool';
import { gridBoxTool } from '../tools/grid-box.tool';
import { gridMoveTool } from '../tools/grid-move.tool';
import { measureTool } from '../tools/measure.tool';
import { panTool } from '../tools/pan.tool';
import { pingTool } from '../tools/ping.tool';
import { selectTool } from '../tools/select.tool';
import { VttPointerInput } from './pointer-input';
import { VttAnimation, VttRenderLoop } from './render-loop';
import { createStageParts, maxTextureSize } from './stage-setup';
import { VttTheme } from './theme';

export const VTT_BUILT_IN_TOOLS: readonly VttToolFactory[] = [
  selectTool,
  measureTool,
  areasTool,
  pingTool,
  panTool,
  gridBoxTool,
  gridMoveTool,
  cellsDrawTool,
];

export interface VttStageOptions {
  host: HTMLElement;
  profile: VttProfile;
  system: VttSystem;
  layers: readonly VttLayerFactory[];
  tools: readonly VttToolFactory[];
  /** Where the camera was, when the stage is made again (a profile change) */
  camera: VttCamera | null;
  /** The icon font badge icons come from (VTT_ICON_FONT) */
  iconFont: string;
  emit: VttToolEmit & {
    problem(text: string): void;
    mapSize(size: VttSize | null): void;
    drop(drop: VttDrop): void;
    menu(menu: VttContextMenu): void;
  };
}

/** Everything Pixi for one canvas. No ticker: a frame is drawn only when something changed */
export class VttStage {
  private scene: VttScene | null = null;
  private tokens: ReadonlyMap<string, VttToken> = new Map();
  private terrainRuns: readonly VttCellRun[] = [];
  private terrain: ReadonlySet<string> = new Set();
  private selectedIds: readonly string[] = [];
  private toolId: VttToolId = 'select';
  private dragPath: VttDragPath = 'straight';
  private movementLeft: ReadonlyMap<string, number> = new Map();
  private cellsPen: VttCellsPen = { shape: 'brush', mark: true };
  private areaMode: VttAreaMode = 'select';
  private currentCamera: VttCamera;
  private fitted = false;
  private readonly handlers = new Map<VttToolId, VttToolHandler>();
  private readonly toolFactories: Map<VttToolId, VttToolFactory>;
  private readonly layers: VttLayer[];
  private readonly tokenLayer: VttTokensLayer;
  private readonly gridLayer: VttGridLayer;
  private readonly areaLayer: VttAreaLayer;
  /** where a drag from the page would land, so its preview is redrawn only when that changes */
  private dragKey = '';
  private readonly preview: VttPreviewLayer;
  private readonly measureLayer: VttMeasureLayer;
  private readonly pings: VttPingLayer;
  private readonly loop: VttRenderLoop;
  private readonly input: VttPointerInput;
  private readonly resize: ResizeObserver;
  private readonly ctx: VttCanvasContext;
  private readonly toolCtx: VttToolContext;
  private readonly world: Container;

  static async create(options: VttStageOptions): Promise<VttStage> {
    const { app, theme, labelFont, art } = await createStageParts(options);
    return new VttStage(app, options, theme, labelFont, art);
  }

  private constructor(
    private readonly app: Application,
    private readonly options: VttStageOptions,
    theme: VttTheme,
    private readonly labelFont: string,
    private readonly art: VttTokenArt,
  ) {
    // a render group: panning and zooming change its one matrix, not every token's transform
    const world = new Container({
      isRenderGroup: true,
      sortableChildren: true,
      eventMode: 'none',
      interactiveChildren: false,
    });
    app.stage.eventMode = 'none';
    app.stage.addChild(world);
    this.world = world;
    this.currentCamera = options.camera ?? { x: 0, y: 0, scale: 1 };
    this.fitted = options.camera !== null;
    this.loop = new VttRenderLoop(() => app.render(), options.profile.animationFps);

    const ctx: VttCanvasContext = {
      renderer: app.renderer as Renderer,
      theme,
      profile: options.profile,
      system: options.system,
      maxTextureSize: maxTextureSize(app.renderer as Renderer),
      labelFont,
      scene: () => this.scene,
      geometry: () => this.geometry(),
      terrain: () => this.terrain,
      camera: () => this.currentCamera,
      invalidate: () => this.loop.invalidate(),
      animate: (step: VttAnimation) => this.loop.animate(step),
      problem: (text) => options.emit.problem(text),
      mapSize: (size) => options.emit.mapSize(size),
    };
    this.ctx = ctx;
    this.tokenLayer = new VttTokensLayer(ctx, art);
    // the icon font can arrive after the tokens are drawn: draw them again with their icons
    art.icons.onReady = () => {
      this.tokenLayer.relayout();
      this.areaLayer.relayout();
    };
    this.gridLayer = new VttGridLayer(ctx);
    this.areaLayer = new VttAreaLayer(ctx, art.icons);
    this.preview = new VttPreviewLayer(ctx);
    this.measureLayer = new VttMeasureLayer(ctx);
    this.pings = new VttPingLayer(ctx, art.ring);
    this.layers = [
      new VttMapLayer(ctx),
      this.gridLayer,
      this.areaLayer,
      this.tokenLayer,
      this.measureLayer,
      this.preview,
      this.pings,
      ...options.layers.map((f) => f.create(ctx)),
    ];
    for (const layer of this.layers) layer.attach(world);

    const canvas = app.canvas as HTMLCanvasElement;
    this.toolCtx = {
      ...ctx,
      tokens: this.tokenLayer,
      areas: this.areaLayer,
      preview: this.preview,
      measure: this.measureLayer,
      dragPath: () => this.dragPath,
      movementLeft: (tokenId: string) => this.movementLeft.get(tokenId) ?? null,
      cellsPen: () => this.cellsPen,
      areaMode: () => this.areaMode,
      grid: this.gridLayer,
      emit: options.emit,
      panBy: (dx, dy) => this.setCamera(panBy(this.currentCamera, dx, dy)),
      setCursor: (cursor) => {
        if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
      },
    };
    // a game's tool with a built-in id replaces it
    this.toolFactories = new Map(
      [...VTT_BUILT_IN_TOOLS, ...options.tools].map((f): [VttToolId, VttToolFactory] => [f.id, f]),
    );

    this.input = new VttPointerInput(canvas, {
      pointer: (screen, e) => this.pointer(screen, e),
      tool: () => this.tool(),
      panBy: (dx, dy) => this.setCamera(panBy(this.currentCamera, dx, dy)),
      zoomAround: (screen, factor) => this.setCamera(zoomAround(this.currentCamera, screen, factor)),
      menu: (screen, client) => this.menu(screen, client),
      dragOver: (screen, size) => this.dragOver(screen, size),
      drop: (screen, payload, size) => {
        const cell = this.dropCell(screen, size);
        if (cell) options.emit.drop({ payload, cell, sizeCells: size });
      },
    });
    this.input.attach();
    this.resize = new ResizeObserver(() => this.onResize());
    this.resize.observe(options.host);
    this.setCamera(this.currentCamera);
  }

  get profile(): VttProfile {
    return this.options.profile;
  }

  get camera(): VttCamera {
    return this.currentCamera;
  }

  setScene(scene: VttScene | null): void {
    if (scene === this.scene) return;
    const previous = this.scene;
    this.scene = scene;
    // another scene starts fitted; the first one on a remade stage keeps the camera it was given
    if (previous && scene?.id !== previous.id) {
      this.input.reset();
      this.preview.clear();
      this.fitted = false;
    }
    for (const layer of this.layers) layer.setScene?.(scene);
    if (!this.fitted) this.fit();
    this.loop.invalidate();
  }

  setTokens(tokens: ReadonlyMap<string, VttToken>): void {
    if (tokens === this.tokens) return;
    this.tokens = tokens;
    for (const layer of this.layers) layer.setTokens?.(tokens);
  }

  /** Marked areas over the grid (an arrival zone) */
  setAreas(areas: readonly VttArea[]): void {
    this.areaLayer.setAreas(areas);
  }
  /** The difficult terrain, whether or not the viewer shows it */
  setTerrain(runs: readonly VttCellRun[]): void {
    if (runs === this.terrainRuns) return;
    this.terrainRuns = runs;
    this.terrain = cellsOf(runs);
    this.measureLayer.terrainChanged();
  }
  /** By token: the movement left this turn, for a drag to light the steps past it */
  setMovementLeft(left: ReadonlyMap<string, number>): void {
    this.movementLeft = left;
  }
  setDragPath(path: VttDragPath): void {
    this.dragPath = path;
  }
  setCellsPen(pen: VttCellsPen): void {
    this.cellsPen = pen;
  }
  setAreaMode(mode: VttAreaMode): void {
    this.areaMode = mode;
  }
  /** Others' measures on the scene, one a person */
  setSharedMeasures(measures: readonly VttSharedMeasure[]): void {
    this.measureLayer.setShared(measures);
  }
  /** The viewer's own measure (null: none), and how they measure */
  setMeasure(measure: VttMeasure | null, settings: VttMeasureSettings): void {
    this.measureLayer.setSettings(settings);
    this.measureLayer.show(measure);
  }

  setBadgeView(view: VttBadgeView): void {
    this.tokenLayer.setBadgeView(view);
  }

  setSelected(tokenIds: readonly string[]): void {
    if (tokenIds === this.selectedIds) return;
    this.selectedIds = tokenIds;
    this.tokenLayer.setSelected(tokenIds);
  }

  setGridLineWidth(cssPx: number): void {
    this.gridLayer.setLineWidth(cssPx);
  }

  /** While fitting the grid: the area it covers whatever its offset (the map) */
  setGridCover(cover: VttRect | null): void {
    this.gridLayer.setCover(cover);
  }

  /** While fitting the grid: the corner it's pinned at, drawn as a dot */
  setGridPin(pin: VttPoint | null): void {
    this.gridLayer.setPin(pin);
  }

  setTool(id: VttToolId): void {
    if (id === this.toolId) return;
    this.input.reset();
    this.toolCtx.setCursor('');
    // the old tool's hover preview would stay until the new one draws
    this.preview.clear();
    this.toolId = id;
  }

  addPings(pings: readonly VttPing[]): void {
    this.pings.add(pings, this.scene);
  }

  zoomBy(factor: number): void {
    const { width, height } = this.app.screen;
    this.setCamera(zoomAround(this.currentCamera, { x: width / 2, y: height / 2 }, factor));
  }

  /** The whole scene in view, at no more than 100% */
  fit(): void {
    const scene = this.scene;
    const { width, height } = this.app.screen;
    if (!scene || width <= 1 || height <= 1) return;
    this.fitted = true;
    this.setCamera(
      fitRect(
        {
          x: scene.gridOffset.x,
          y: scene.gridOffset.y,
          width: scene.widthCells * scene.cellPx,
          height: scene.heightCells * scene.cellPx,
        },
        { width, height },
      ),
    );
  }

  destroy(): void {
    this.input.detach();
    this.resize.disconnect();
    this.loop.destroy();
    for (const layer of this.layers) layer.destroy();
    this.art.disc.destroy(true);
    this.art.ring.destroy(true);
    this.art.emphasis.destroy(true);
    this.art.icons.destroy();
    BitmapFont.uninstall(this.labelFont);
    // releaseGlobalResources: a profile change makes a new app in this tab, which would otherwise
    // reuse this one's pooled batches and textures (flicker, stale textures). Textures aren't destroyed
    // with the stage: the layers freed theirs, and Texture.WHITE is shared by everything
    this.app.destroy({ removeView: true, releaseGlobalResources: true }, { children: true });
  }

  private geometry(): VttGridGeometry | null {
    return this.scene ? geometryOf(this.scene) : null;
  }

  private tool(): VttToolHandler | null {
    let handler = this.handlers.get(this.toolId);
    if (!handler) {
      const factory = this.toolFactories.get(this.toolId);
      if (!factory) return null;
      handler = factory.create(this.toolCtx);
      this.handlers.set(this.toolId, handler);
    }
    return handler;
  }

  private pointer(screen: VttPoint, event: MouseEvent): VttToolPointer | null {
    const scene = this.scene;
    const geometry = this.geometry();
    if (!scene || !geometry) return null;
    const at = toScene(this.currentCamera, screen);
    const cells: Cell = geometry.cellsAt(scene, at);
    return {
      screen,
      scene: at,
      cells,
      cell: geometry.cellAt(scene, at),
      shift: event.shiftKey,
      alt: event.altKey,
      mod: event.ctrlKey || event.metaKey,
      pointerType: 'pointerType' in event ? (event as PointerEvent).pointerType : 'mouse',
    };
  }

  private setCamera(camera: VttCamera): void {
    this.currentCamera = camera;
    this.world.position.set(camera.x, camera.y);
    this.world.scale.set(camera.scale);
    for (const layer of this.layers) layer.setView?.(camera);
    this.loop.invalidate();
  }

  /** Where something dropped at `screen` lands: its middle under the pointer, snapped by the grid */
  private dropCell(screen: VttPoint, sizeCells: number): Cell | null {
    const scene = this.scene;
    const geometry = this.geometry();
    if (!scene || !geometry) return null;
    const cells = geometry.cellsAt(scene, toScene(this.currentCamera, screen));
    return geometry.place(scene, cells, { x: sizeCells / 2, y: sizeCells / 2 }, sizeCells);
  }

  private dragOver(screen: VttPoint | null, sizeCells: number | null): void {
    const size = sizeCells ?? 1;
    const cell = screen ? this.dropCell(screen, size) : null;
    const key = cell ? `${cell.x},${cell.y},${size}` : '';
    if (key === this.dragKey) return;
    this.dragKey = key;
    const scene = this.scene;
    if (!cell || !scene) {
      this.preview.clear();
      return;
    }
    const { cellPx, gridOffset } = scene;
    const side = size * cellPx;
    const box = { x: gridOffset.x + cell.x * cellPx, y: gridOffset.y + cell.y * cellPx, width: side, height: side };
    this.preview.showBox(box, '');
  }

  private menu(screen: VttPoint, client: VttPoint): void {
    const scene = this.scene;
    const geometry = this.geometry();
    if (!scene || !geometry) return;
    const at = toScene(this.currentCamera, screen);
    const token = this.tokenLayer.tokenAt(geometry.cellsAt(scene, at));
    this.options.emit.menu({ cell: geometry.cellAt(scene, at), tokenId: token?.id ?? null, client });
  }

  private onResize(): void {
    const { clientWidth, clientHeight } = this.options.host;
    if (clientWidth < 1 || clientHeight < 1) return;
    this.app.renderer.resize(clientWidth, clientHeight);
    this.input.measure();
    if (!this.fitted) this.fit();
    this.loop.invalidate();
  }
}
