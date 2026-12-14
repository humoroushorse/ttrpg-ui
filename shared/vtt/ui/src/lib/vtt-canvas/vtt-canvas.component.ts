import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  Cell,
  VTT_DEFAULT_VIEW_SETTINGS,
  VTT_PROFILES,
  VTT_SYSTEM,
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
  VttSelectMode,
  VttSharedMeasure,
  VttSize,
  VttToken,
  VttTokenMove,
  VttToolId,
} from '@ttrpg-ui/shared/vtt/models';
import { VttCamera } from '@ttrpg-ui/shared/vtt/util';
import { VTT_ICON_FONT, VTT_LAYERS, VTT_TOOLS, VttToolAction } from '../canvas-api';
import { VttStage } from '../render/stage';

/**
 * The table's canvas. It draws what it's given and emits what the viewer did; the page passes the
 * store's signals in and its outputs to the store. Pixi works outside Angular: inputs reach it through
 * one effect, and pointer moves never touch change detection.
 */
@Component({
  selector: 'lib-vtt-canvas',
  template: '',
  // the areas' hover text goes with the pointer
  host: { '(pointerleave)': 'areasHover.emit(null)' },
  styleUrl: './vtt-canvas.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VttCanvasComponent {
  readonly scene = input<VttScene | null>(null);
  readonly tokens = input<ReadonlyMap<string, VttToken>>(new Map());
  readonly selectedIds = input<readonly string[]>([]);
  readonly tool = input<VttToolId>('select');
  readonly profile = input<VttProfile>(VTT_PROFILES.desktop);
  readonly pings = input<readonly VttPing[]>([]);
  /** The viewer's grid line width, in CSS pixels */
  readonly gridLinePx = input(1);
  /** While the GM fits the grid: the corner it's pinned at (scene pixels) */
  readonly gridPin = input<VttPoint | null>(null);
  /** While the GM fits the grid: the area it covers whatever its offset (the map), so its edges don't jump */
  readonly gridCover = input<VttRect | null>(null);
  /** Marked areas over the grid (an arrival zone) */
  readonly areas = input<readonly VttArea[]>([]);
  /** Difficult terrain's cells, which the measure and a drag's path price higher (shown or not) */
  readonly terrain = input<readonly VttCellRun[]>([]);
  /** The viewer's own measure: what the measure tool drew (measureChange), or the page's (the keyboard's) */
  readonly measure = input<VttMeasure | null>(null);
  /** Others' measures on the scene, with who drew them */
  readonly sharedMeasures = input<readonly VttSharedMeasure[]>([]);
  /** The measure tool picked, whether a measure stays, how shapes show */
  readonly measureSettings = input<VttMeasureSettings>(VTT_DEFAULT_VIEW_SETTINGS.measure);
  /** A dragged token's path: straight, warning of what's in the way, or smart, round it */
  readonly dragPath = input<VttDragPath>('straight');
  /** by token: the movement left this turn (the game's count), lighting a drag's steps past it */
  readonly movementLeft = input<ReadonlyMap<string, number>>(new Map());
  /** How the cells tool draws: a brush, or a shape that marks or unmarks */
  readonly cellsPen = input<VttCellsPen>({ shape: 'brush', mark: true });
  /** What the Areas tool's press does: pick an area, or slide one */
  readonly areaMode = input<VttAreaMode>('select');
  /** Which badges tokens show: on all or the selected one, which groups, per token */
  readonly badgeView = input<VttBadgeView>({ mode: 'all', hiddenGroups: [], tokens: {} });
  /**
   * Anything that changes when the page's theme does, once its stylesheet has loaded; a new value
   * re-reads the theme's colors (Pixi can't read CSS variables, so they're read once per stage)
   */
  readonly theme = input<unknown>(null);

  /** One token, or several dragged together */
  readonly tokensMove = output<VttTokenMove[]>();
  readonly ping = output<Cell>();
  readonly tokenSelect = output<string | null>();
  /** Several picked at once: a box, or Shift / Cmd (Ctrl) with a click */
  readonly tokensSelect = output<{ tokenIds: string[]; mode: VttSelectMode }>();
  /** A token Option-clicked (Alt on Windows) */
  readonly tokenQuickLook = output<string>();
  /** the named areas under the mouse, and where on the page (viewport pixels); null when it left them */
  readonly areasHover = output<{ areaIds: string[]; client: VttPoint } | null>();
  /** The measure tool drew one, or let it go (null); done: the drag ended, the measure kept or gone */
  readonly measureChange = output<{ measure: VttMeasure | null; done: boolean }>();
  /** A game tool's result (an area placed) */
  readonly toolAction = output<VttToolAction>();
  /** Something the viewer should know (a map that can't load) */
  readonly problem = output<string>();
  /** The map image's own size once it loads, null without one (fitting the grid needs it) */
  readonly mapSize = output<VttSize | null>();
  /** The page's own drag (VTT_DRAG_TYPE, from a token tray) dropped on the scene */
  readonly dropped = output<VttDrop>();
  /** A right-click that didn't pan: open the page's menu there */
  readonly contextMenu = output<VttContextMenu>();

  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly system = inject(VTT_SYSTEM);
  private readonly extraLayers = inject(VTT_LAYERS, { optional: true }) ?? [];
  private readonly extraTools = inject(VTT_TOOLS, { optional: true }) ?? [];
  private readonly iconFont = inject(VTT_ICON_FONT);
  private stage: VttStage | null = null;
  /** bumped when a stage is ready, so the effect feeds the new one */
  private readonly stageVersion = signal(0);
  private destroyed = false;
  private starting = false;
  /** the theme the stage was made with */
  private stageTheme: unknown = null;

  constructor() {
    afterNextRender(() => void this.start(null));
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.stage?.destroy();
      this.stage = null;
    });
    // one effect, in this order: the token layer lays tokens out on the scene's grid
    effect(() => {
      this.stageVersion();
      const scene = this.scene();
      const tokens = this.tokens();
      const selectedIds = this.selectedIds();
      const tool = this.tool();
      const pings = this.pings();
      const gridLinePx = this.gridLinePx();
      const gridPin = this.gridPin();
      const gridCover = this.gridCover();
      const areas = this.areas();
      const terrain = this.terrain();
      const measure = this.measure();
      const measureSettings = this.measureSettings();
      const sharedMeasures = this.sharedMeasures();
      const dragPath = this.dragPath();
      const movementLeft = this.movementLeft();
      const cellsPen = this.cellsPen();
      const areaMode = this.areaMode();
      const badgeView = this.badgeView();
      untracked(() => {
        const stage = this.stage;
        if (!stage) return;
        // before the scene, so the grid's first tile has the right lines
        stage.setGridLineWidth(gridLinePx);
        stage.setScene(scene);
        stage.setGridPin(gridPin);
        stage.setGridCover(gridCover);
        stage.setAreas(areas);
        stage.setTerrain(terrain);
        stage.setMeasure(measure, measureSettings);
        stage.setSharedMeasures(sharedMeasures);
        stage.setDragPath(dragPath);
        stage.setMovementLeft(movementLeft);
        stage.setCellsPen(cellsPen);
        stage.setAreaMode(areaMode);
        // before the tokens and the selection, so they're laid out once with the right badges
        stage.setBadgeView(badgeView);
        stage.setTokens(tokens);
        stage.setSelected(selectedIds);
        stage.setTool(tool);
        stage.addPings(pings);
      });
    });
    // antialias and resolution are fixed when the WebGL context is made, so a new profile is a new
    // stage; so is a new theme, whose colors are baked into the label font and the tints. Rare, and it
    // decodes the map again (about a second for a big one)
    effect(() => {
      this.profile();
      this.theme();
      untracked(() => {
        if (this.stage && this.stale()) void this.start(this.stage.camera);
      });
    });
  }

  zoomBy(factor: number): void {
    this.stage?.zoomBy(factor);
  }

  fit(): void {
    this.stage?.fit();
  }

  private stale(): boolean {
    return !!this.stage && (this.stage.profile !== this.profile() || this.stageTheme !== this.theme());
  }

  private async start(camera: VttCamera | null): Promise<void> {
    if (this.starting) return;
    this.starting = true;
    this.stage?.destroy();
    this.stage = null;
    this.stageTheme = this.theme();
    try {
      const stage = await VttStage.create({
        host: this.host,
        profile: this.profile(),
        system: this.system,
        layers: this.extraLayers,
        tools: this.extraTools,
        camera,
        iconFont: this.iconFont,
        emit: {
          move: (moves) => this.tokensMove.emit(moves),
          ping: (at) => this.ping.emit(at),
          select: (tokenId) => this.tokenSelect.emit(tokenId),
          selectMany: (tokenIds, mode) => this.tokensSelect.emit({ tokenIds, mode }),
          quickLook: (tokenId) => this.tokenQuickLook.emit(tokenId),
          areasHover: (areaIds, at) => {
            if (!at) {
              this.areasHover.emit(null);
              return;
            }
            const box = this.host.getBoundingClientRect();
            this.areasHover.emit({ areaIds, client: { x: box.left + at.x, y: box.top + at.y } });
          },
          measure: (measure, done) => this.measureChange.emit({ measure, done }),
          action: (name, payload) => this.toolAction.emit({ tool: this.tool(), name, payload }),
          problem: (text) => this.problem.emit(text),
          mapSize: (size) => this.mapSize.emit(size),
          drop: (drop) => this.dropped.emit(drop),
          menu: (menu) => this.contextMenu.emit(menu),
        },
      });
      if (this.destroyed) {
        stage.destroy();
        return;
      }
      this.stage = stage;
      this.stageVersion.update((v) => v + 1);
    } catch (error) {
      this.problem.emit(`The table can't draw here: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.starting = false;
    }
    // the profile or theme changed while this one was being made
    if (this.stage && this.stale()) void this.start(this.stage.camera);
  }
}
