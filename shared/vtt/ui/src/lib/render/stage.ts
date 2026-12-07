import { Application, BitmapFont, Container, CullerPlugin, extensions, Renderer, RendererType, Ticker } from 'pixi.js';
import type { WebGLRenderer, WebGPURenderer } from 'pixi.js';
import {
  Cell,
  VttArea,
  VttBadgeView,
  VttContextMenu,
  VttDrop,
  VttPing,
  VttPoint,
  VttProfile,
  VttRect,
  VttScene,
  VttSize,
  VttSystem,
  VttToken,
  VttToolId,
} from '@ttrpg-ui/shared/vtt/models';
import { fitRect, geometryOf, panBy, toScene, VttCamera, VttGridGeometry, zoomAround } from '@ttrpg-ui/shared/vtt/util';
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
import { VttPingLayer } from '../layers/ping-layer';
import { VttPreviewLayer } from '../layers/preview-layer';
import { VttTokenArt, VttTokensLayer } from '../layers/token-layer';
import { cellsBoxTool } from '../tools/cells-box.tool';
import { gridBoxTool } from '../tools/grid-box.tool';
import { gridMoveTool } from '../tools/grid-move.tool';
import { measureTool } from '../tools/measure.tool';
import { panTool } from '../tools/pan.tool';
import { pingTool } from '../tools/ping.tool';
import { selectTool } from '../tools/select.tool';
import { VttIcons } from './icons';
import { shapeTexture } from './images';
import { VttPointerInput } from './pointer-input';
import { VttAnimation, VttRenderLoop } from './render-loop';
import { readTheme, VttTheme } from './theme';

export const VTT_BUILT_IN_TOOLS: readonly VttToolFactory[] = [
  selectTool,
  measureTool,
  pingTool,
  panTool,
  gridBoxTool,
  gridMoveTool,
  cellsBoxTool,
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

let cullerAdded = false;
let fonts = 0;

/** What the shared ring and disc textures are drawn at; ring width as a share of it */
const ART_PX = 256;
const RING_SHARE = 0.06;

/** Everything Pixi for one canvas. No ticker: a frame is drawn only when something changed */
export class VttStage {
  private scene: VttScene | null = null;
  private tokens: ReadonlyMap<string, VttToken> = new Map();
  private selectedId: string | null = null;
  private toolId: VttToolId = 'select';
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
  private readonly pings: VttPingLayer;
  private readonly loop: VttRenderLoop;
  private readonly input: VttPointerInput;
  private readonly resize: ResizeObserver;
  private readonly ctx: VttCanvasContext;
  private readonly toolCtx: VttToolContext;
  private readonly world: Container;

  static async create(options: VttStageOptions): Promise<VttStage> {
    if (!cullerAdded) {
      // v8 doesn't cull on its own; this culls the stage before each app.render()
      extensions.add(CullerPlugin);
      cullerAdded = true;
    }
    const { host, profile } = options;
    const canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    const app = new Application();
    await app.init({
      canvas,
      width: Math.max(host.clientWidth, 1),
      height: Math.max(host.clientHeight, 1),
      resolution: Math.min(window.devicePixelRatio || 1, profile.maxResolution),
      autoDensity: true,
      antialias: profile.antialias,
      backgroundAlpha: 0,
      preference: 'webgl',
      autoStart: false,
      sharedTicker: false,
      eventMode: 'none',
      eventFeatures: { move: false, globalMove: false, click: false, wheel: false },
      // frames come only on change, so culling must use this frame's transforms: with last frame's,
      // a token panned into view would stay hidden until something else drew a frame
      culler: { updateTransform: true },
      // the layers free their own textures; Pixi's collector would drop an off-screen map piece after
      // a minute idle, and panning back would re-upload it (up to 256 MB) in one frame
      gcActive: false,
      // the token list (lib-vtt-token-list) is the canvas's keyboard and screen-reader way in; Pixi's own
      // layer would wake on Tab with nothing in it (the stage turns Pixi's events off)
      accessibilityOptions: { enabledByDefault: false, activateOnTab: false },
    });
    // Ticker.system's requestAnimationFrame loop would wake a phone 60 times a second at a still table,
    // and nothing here uses it
    Ticker.system.autoStart = false;
    Ticker.system.stop();
    host.appendChild(canvas);
    const theme = readTheme(host);
    // glyphs drawn before the app's font arrives would be in the fallback font for good
    await Promise.race([
      document.fonts.load(`48px ${theme.fontFamily}`).catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
    const labelFont = `vtt-label-${++fonts}`;
    BitmapFont.install({
      name: labelFont,
      style: {
        fontFamily: theme.fontFamily,
        fontSize: 48,
        fill: theme.onSurface,
        stroke: { color: theme.surface, width: 6, join: 'round' },
      },
      // labels grow with the zoom (to 400%), so glyphs at twice their size stay sharp most of the way
      resolution: 2,
      // room for the stroke, or it's clipped at the glyph's edge
      padding: 8,
      chars: [[' ', '~']],
    });
    const art: VttTokenArt = {
      disc: shapeTexture(ART_PX, (ctx, size) => {
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
        ctx.fill();
      }),
      ring: shapeTexture(ART_PX, (ctx, size) => {
        ctx.lineWidth = size * RING_SHARE;
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, (size - ctx.lineWidth) / 2 - 1, 0, Math.PI * 2);
        ctx.stroke();
      }),
      emphasis: shapeTexture(ART_PX, (ctx, size) => {
        ctx.lineWidth = size * RING_SHARE * 2;
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, (size - ctx.lineWidth) / 2 - 1, 0, Math.PI * 2);
        ctx.stroke();
      }),
      icons: new VttIcons(options.iconFont),
    };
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
      camera: () => this.currentCamera,
      invalidate: () => this.loop.invalidate(),
      animate: (step: VttAnimation) => this.loop.animate(step),
      problem: (text) => options.emit.problem(text),
      mapSize: (size) => options.emit.mapSize(size),
    };
    this.ctx = ctx;
    this.tokenLayer = new VttTokensLayer(ctx, art);
    // the icon font can arrive after the tokens are drawn: draw them again with their icons
    art.icons.onReady = () => this.tokenLayer.relayout();
    this.gridLayer = new VttGridLayer(ctx);
    this.areaLayer = new VttAreaLayer(ctx);
    this.preview = new VttPreviewLayer(ctx);
    this.pings = new VttPingLayer(ctx, art.ring);
    this.layers = [
      new VttMapLayer(ctx),
      this.gridLayer,
      this.areaLayer,
      this.tokenLayer,
      this.preview,
      this.pings,
      ...options.layers.map((f) => f.create(ctx)),
    ];
    for (const layer of this.layers) layer.attach(world);

    const canvas = app.canvas as HTMLCanvasElement;
    this.toolCtx = {
      ...ctx,
      tokens: this.tokenLayer,
      preview: this.preview,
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

  setBadgeView(view: VttBadgeView): void {
    this.tokenLayer.setBadgeView(view);
  }

  setSelected(tokenId: string | null): void {
    if (tokenId === this.selectedId) return;
    this.selectedId = tokenId;
    this.tokenLayer.setSelected(tokenId);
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

function maxTextureSize(renderer: Renderer): number {
  if (renderer.type === RendererType.WEBGL) {
    const gl = (renderer as WebGLRenderer).gl;
    return gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  }
  if (renderer.type === RendererType.WEBGPU)
    return (renderer as WebGPURenderer).gpu.device.limits.maxTextureDimension2D;
  return 4096;
}
