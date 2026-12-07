import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { pageMeta } from '@ttrpg-ui/shared/core/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { SharedThemeService } from '@ttrpg-ui/shared/theme/data-access';
import { SharedThemePickerComponent } from '@ttrpg-ui/shared/theme/ui';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import {
  Cell,
  VTT_SYSTEM,
  VttArea,
  VttCellRect,
  VttContextMenu,
  VttDrop,
  VttGridDraft,
  VttRect,
  VttSize,
  VttToken,
} from '@ttrpg-ui/shared/vtt/models';
import {
  VttCanvasComponent,
  VttGridFitComponent,
  VttGridFitMode,
  VttPanelDirective,
  VttPanelToggle,
  VttSettingsMenuComponent,
  VttToolAction,
  VttToolbarComponent,
  VttTokenListComponent,
  VttZoom,
} from '@ttrpg-ui/shared/vtt/ui';
import { fitGridToArea, fitGridToBox, gridCellsFor, gridOnMap } from '@ttrpg-ui/shared/vtt/util';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import {
  DndVttAddEffectService,
  DndVttDownDialogService,
  DndVttFrameCombatComponent,
  DndVttGmPanelComponent,
  DndVttInitiativeComponent,
  DndVttMonsterPickerComponent,
  DndVttStatBlockComponent,
  DndVttPlayerTrayComponent,
  DndVttStatusPanelComponent,
  DndVttTokenCardComponent,
  sheetLink,
} from '@ttrpg-ui/features/dnd/vtt/ui';
import { promptDownedMarkers } from './downed-markers';
import { MenuItem, tableMenuItems } from './table-menu';

/** each zoom button step */
const ZOOM_STEP = 1.25;

/** The DM fitting the scene's grid to its map */
interface GridFit {
  draft: VttGridDraft;
  mode: VttGridFitMode;
  /** how many cells the box goes around */
  across: number;
  down: number;
}

/**
 * The campaign's table, the whole tab (the route hides the app's toolbar and sidenav). Players see the
 * scene they're on and follow it; DMs can open another with ?scene= to prepare it.
 */
@Component({
  selector: 'lib-page-dnd-vtt-table',
  imports: [
    DndVttFrameCombatComponent,
    DndVttGmPanelComponent,
    DndVttInitiativeComponent,
    DndVttMonsterPickerComponent,
    DndVttStatBlockComponent,
    DndVttPlayerTrayComponent,
    DndVttStatusPanelComponent,
    DndVttTokenCardComponent,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatSlideToggleModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    RouterLink,
    SharedThemePickerComponent,
    VttCanvasComponent,
    VttGridFitComponent,
    VttPanelDirective,
    VttSettingsMenuComponent,
    VttToolbarComponent,
    VttTokenListComponent,
  ],
  templateUrl: './page-dnd-vtt-table.component.html',
  styleUrl: './page-dnd-vtt-table.component.scss',
  // one table per tab, gone with the page
  providers: [DndVttTableStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndVttTableComponent {
  /** route param */
  readonly campaignId = input.required<string>();
  /** ?scene=: a DM preparing a scene; absent follows the table */
  readonly scene = input<string | undefined>();

  protected readonly store = inject(DndVttTableStore);
  protected readonly settings = inject(VttSettingsService);
  /** the theme once its stylesheet has loaded, so the canvas reads the new colors, not the old */
  protected readonly appliedTheme = inject(SharedThemeService).getAppliedTheme();
  private readonly notifications = inject(SharedNotificationService);
  private readonly addEffectDialog = inject(DndVttAddEffectService);
  private readonly confirm = inject(SharedConfirmService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly canvas = viewChild(VttCanvasComponent);
  private readonly menuTrigger = viewChild(MatMenuTrigger);
  private readonly injector = inject(Injector);

  protected readonly gm = computed(() => this.store.role() === 'gm');
  /** what the settings menu lets the viewer show or hide on tokens */
  protected readonly badgeGroups = inject(VTT_SYSTEM).badgeGroups ?? [];
  /** the map image's own size, once it loads */
  protected readonly mapSize = signal<VttSize | null>(null);
  protected readonly fitting = signal<GridFit | null>(null);
  /** while fitting, the grid covers the whole map, whatever its offset */
  protected readonly gridCover = computed(() => {
    const map = this.mapSize();
    return this.fitting() && map ? { x: 0, y: 0, width: map.width, height: map.height } : null;
  });
  /** what the canvas draws: the scene, or while fitting, the scene with the draft grid over the whole map */
  protected readonly canvasScene = computed(() => {
    const scene = this.store.scene();
    const fit = this.fitting();
    const map = this.mapSize();
    if (!scene || !fit || !map) return scene;
    // tokens keep their cells from the draft's origin, so they move with the grid as it's slid
    const cells = fit.draft.cells
      ? { widthCells: fit.draft.cells.x, heightCells: fit.draft.cells.y }
      : gridCellsFor(map, fit.draft);
    return { ...scene, cellPx: fit.draft.cellPx, gridOffset: fit.draft.gridOffset, ...cells };
  });
  protected readonly gmOpen = signal(false);
  protected readonly trackerShown = computed(() => !this.settings.hiddenPanels().includes('initiative'));
  /** the toolbar's show/hide buttons: the turn tracker, while there's a fight */
  /** the keyboard's and screen readers' way onto the map; closed until asked for */
  protected readonly tokenListOpen = computed(() => this.settings.openPanels().includes('token-list'));
  protected readonly panelToggles = computed<VttPanelToggle[]>(() => [
    { id: 'token-list', label: 'Token list', icon: 'format_list_bulleted', shown: this.tokenListOpen() },
    ...(this.store.encounter()
      ? [{ id: 'initiative', label: 'Turn tracker', icon: 'format_list_numbered', shown: this.trackerShown() }]
      : []),
  ]);
  /** where focus was when the right-click menu opened (a token list row), for when it closes */
  private menuOpener: HTMLElement | null = null;
  protected readonly campaignLink = computed(() =>
    DndCampaignModels.Campaigns.campaignRoute({ id: this.campaignId() }),
  );
  /** the DM is picking the arrival zone's cells on the map */
  protected readonly drawingZone = signal(false);
  /** a spot picked on the map for the DM's next marker, or a player's next summon */
  protected readonly markerAt = signal<Cell | null>(null);
  protected readonly summonAt = signal<Cell | null>(null);
  /** which DM tools tab to show */
  protected readonly gmTab = signal(0);
  protected readonly trayOpen = signal(false);
  /** the selected token's status list, beside its frame (its frame's "Statuses") */
  protected readonly statusOpen = signal(false);
  /** whether this player has anything to place */
  protected readonly hasTray = computed(() => {
    const summons = this.store.canSummon() && this.store.mine().length > 0;
    return !this.gm() && (this.store.placeable().length > 0 || summons);
  });
  /** the arrival zone, for DMs always, for players when they place their own characters there */
  protected readonly areas = computed<VttArea[]>(() => {
    const zone = this.store.arrivalZone();
    const shown = this.gm() || this.store.tableSettings().arrival === 'players';
    return zone && shown && !this.drawingZone() ? [{ id: 'arrival', rect: zone, tone: 'info' }] : [];
  });
  /** the right-click menu: where it opened and what it offers */
  protected readonly menu = signal<{ at: VttContextMenu; items: MenuItem[] } | null>(null);

  constructor() {
    pageMeta(() => ({
      title: [this.store.scene()?.name ?? 'Table', 'D&D Table'],
      description: "The campaign's virtual tabletop.",
    }));
    promptDownedMarkers(this.store, inject(DndVttDownDialogService));
    let opened: string | null = null;
    effect(() => {
      const campaignId = this.campaignId();
      const scene = this.scene() ?? null;
      untracked(() => {
        if (campaignId !== opened) {
          opened = campaignId;
          this.store.open(campaignId, scene);
        } else if (scene !== this.store.requestedSceneId()) {
          this.store.showScene(scene);
        }
      });
    });
    effect(() => {
      const notice = this.store.notice();
      if (!notice) return;
      untracked(() => {
        this.notifications.openSnackBar(notice.text, 'close', { duration: 5000 });
        this.store.dismissNotice();
      });
    });
    // another scene (opened, switched to, deleted) ends a fit in progress
    let fittedScene: string | null = null;
    effect(() => {
      const id = this.store.scene()?.id ?? null;
      untracked(() => {
        if (id !== fittedScene) this.endFit();
        fittedScene = id;
      });
    });
    // the scene asked for with ?scene= is gone (deleted, or never there) and the table fell back to the
    // current one: the URL follows, so a reload doesn't ask for it again
    effect(() => {
      // after a load, so the first one (asked for by the URL) isn't mistaken for a fallback
      const fellBack = this.store.status() === 'ready' && this.store.requestedSceneId() === null;
      if (fellBack && untracked(this.scene) !== undefined) untracked(() => this.onOpenScene(null));
    });
    // nothing selected (closed, removed, reset): no status panel either, until asked for again
    effect(() => {
      if (this.store.selectedId() === null) untracked(() => this.statusOpen.set(false));
    });
    // the selected token's character for its card, as the viewer may see it
    let cardCharacter: string | null = null;
    effect(() => {
      const characterId = this.store.selected()?.data.characterId ?? null;
      untracked(() => {
        if (characterId === cardCharacter) return;
        cardCharacter = characterId;
        this.store.loadCard(characterId);
      });
    });
    // everyone's characters once the table is up: DMs place them, players place their own
    let charactersLoaded = false;
    effect(() => {
      if (this.store.status() !== 'ready' || charactersLoaded) return;
      charactersLoaded = true;
      untracked(() => this.store.loadCharacters());
    });
    // the DM's lists, fresh each time the panel opens
    effect(() => {
      if (!this.gmOpen() || !this.gm()) return;
      untracked(() => {
        this.store.loadScenes();
        this.store.loadCharacters();
        this.store.loadMembers();
      });
    });
  }

  protected onZoom(zoom: VttZoom): void {
    const canvas = this.canvas();
    if (!canvas) return;
    if (zoom === 'fit') canvas.fit();
    else canvas.zoomBy(zoom === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP);
  }

  /** Opens a scene in this tab only (DMs); null follows the table again */
  protected onOpenScene(sceneId: string | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { scene: sceneId },
      queryParamsHandling: 'merge',
    });
  }

  protected onCreateScene(fields: DndVttModels.Vtt.VttSceneFields): void {
    this.store.createScene(fields, (scene) => this.onOpenScene(scene.id));
  }

  /** The scene shown, as the DM's scene list has it (with its start layout's date) */
  private shownSchema(): DndVttModels.Vtt.VttSceneSchema | null {
    const id = this.store.scene()?.id;
    return this.store.scenes().find((s) => s.id === id) ?? null;
  }

  protected onSaveStart(): void {
    const savedAt = this.shownSchema()?.start_saved_at;
    if (!savedAt) {
      this.store.saveSceneStart();
      return;
    }
    this.confirm
      .ask({
        title: 'Replace the start?',
        message: `The start saved ${new Date(savedAt).toLocaleString()} becomes where the tokens are now.`,
        confirm: 'Replace',
        danger: true,
      })
      .subscribe((yes) => yes && this.store.saveSceneStart());
  }

  protected onResetToStart(): void {
    const name = this.store.scene()?.name ?? 'this scene';
    this.confirm
      .ask({
        title: `Reset ${name} to its start?`,
        message:
          'For everyone on it: tokens placed since go, removed ones come back, and every token goes back to its spot.',
        confirm: 'Reset',
        danger: true,
      })
      .subscribe((yes) => {
        if (!yes) return;
        this.store.select(null);
        this.store.resetSceneToStart();
      });
  }

  protected onDeleteScene(scene: DndVttModels.Vtt.VttSceneSchema): void {
    const inside = this.store.scenes().some((s) => s.parent_id === scene.id) ? ' and the scenes inside it' : '';
    this.confirm
      .ask({
        title: `Delete ${scene.name}${inside}?`,
        message: 'It stays in Recently deleted for a while, so it can be restored.',
        confirm: 'Delete',
        danger: true,
      })
      .subscribe((yes) => yes && this.store.deleteScene(scene.id));
  }

  /** the selected character's card, once loaded (a marker has none) */
  protected cardFor(token: VttToken<DndVttModels.Vtt.DndTokenData>): DndVttModels.Vtt.VttCharacterCardSchema | null {
    const card = this.store.card();
    return token.data.characterId && card?.character_id === token.data.characterId ? card : null;
  }

  /** Clear all in the status list (it asked first): one remove each, as its own Remove does */
  protected onClearEffects(target: DndVttModels.Vtt.DndPlayTarget, effects: readonly { id: string }[]): void {
    for (const effect of effects) this.store.removeEffect(target, effect.id);
  }

  protected onRemoveToken(tokenId: string): void {
    this.store.select(null);
    this.store.removeToken(tokenId);
  }

  protected onFitGrid(): void {
    const scene = this.store.scene();
    if (!scene || !this.mapSize()) return;
    this.gmOpen.set(false);
    this.fitting.set({
      draft: { cellPx: scene.cellPx, gridOffset: { ...scene.gridOffset } },
      mode: 'box',
      across: 3,
      down: 3,
    });
    this.store.setTool('grid-box');
  }

  protected onToolAction(action: VttToolAction): void {
    if (action.name === 'cells.box' && this.drawingZone()) {
      this.store.setArrivalZone(action.payload as VttCellRect);
      this.endZone();
      return;
    }
    const fit = this.fitting();
    if (!fit) return;
    if (action.name === 'grid.box' && fit.mode === 'area') {
      // the grid's whole area: a first guess at its squares from the cell size so far, typed over after
      const box = action.payload as VttRect;
      const across = Math.max(1, Math.round(box.width / fit.draft.cellPx));
      this.fitting.set({ ...fit, draft: fitGridToArea(box, across) });
    } else if (action.name === 'grid.box') {
      // the box sets the cell size and where the grid starts; then the grid is slid to sit on the map's
      this.fitting.set({ ...fit, draft: fitGridToBox(action.payload as VttRect, fit.across, fit.down), mode: 'move' });
      this.store.setTool('grid-move');
    } else if (action.name === 'grid.move') {
      this.fitting.set({ ...fit, draft: action.payload as VttGridDraft });
    }
  }

  protected onFitMode(mode: VttGridFitMode): void {
    const fit = this.fitting();
    if (!fit) return;
    this.fitting.set({ ...fit, mode });
    this.store.setTool(mode === 'move' ? 'grid-move' : 'grid-box');
  }

  protected onFitDraft(draft: VttGridDraft): void {
    const fit = this.fitting();
    if (fit) this.fitting.set({ ...fit, draft });
  }

  protected onFitBoxCells(cells: { across: number; down: number }): void {
    const fit = this.fitting();
    if (fit) this.fitting.set({ ...fit, ...cells });
  }

  protected onFitSave(): void {
    const fit = this.fitting();
    const map = this.mapSize();
    if (!fit || !map) return;
    // only the whole squares on the map (and in the drawn area), cell (0, 0) the first of them; tokens
    // keep their cell numbers
    const grid = gridOnMap(map, fit.draft);
    const { widthCells, heightCells } = grid;
    this.store.saveGrid(
      {
        cell_px: grid.cellPx,
        grid_offset_x: grid.gridOffset.x,
        grid_offset_y: grid.gridOffset.y,
        width_cells: widthCells,
        height_cells: heightCells,
      },
      () => this.endFit(),
    );
  }

  protected endFit(): void {
    if (!this.fitting()) return;
    this.fitting.set(null);
    this.store.setTool('select');
  }

  protected onDrawZone(): void {
    this.gmOpen.set(false);
    this.drawingZone.set(true);
    this.store.setTool('cells-box');
  }

  protected endZone(): void {
    if (!this.drawingZone()) return;
    this.drawingZone.set(false);
    this.store.setTool('select');
  }

  /** A character from a tray dropped on the map */
  protected onDrop(drop: VttDrop): void {
    let drag: DndVttModels.Vtt.DndTrayDrag;
    try {
      drag = JSON.parse(drop.payload) as DndVttModels.Vtt.DndTrayDrag;
    } catch {
      return;
    }
    if (drag?.kind === 'character' && typeof drag.characterId === 'string') {
      this.store.placeCharacterAt(drag.characterId, drop.cell);
    } else if (drag?.kind === 'monster' && typeof drag.monsterId === 'string' && this.gm()) {
      this.store.placeMonsters({ ...drag, at: drop.cell });
    }
  }

  /** A right-click on the map: what can be done there, in a menu at the pointer */
  protected onPanelShown(id: string, shown: boolean): void {
    if (id === 'token-list') this.settings.setPanelOpen(id, shown);
    else this.settings.setPanelShown(id, shown);
  }

  protected onMenuClosed(): void {
    this.menu.set(null);
    // the menu gives focus back to its anchor, which can't take it; after it tried
    const opener = this.menuOpener;
    this.menuOpener = null;
    setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body) opener?.focus();
    });
  }

  protected onContextMenu(at: VttContextMenu): void {
    this.menuOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const items = tableMenuItems(at, this.store, this.gm(), {
      addStatus: (tokenId) => this.openAddEffect(tokenId),
      sheetOf: (token) => sheetLink(token, this.gm(), this.cardFor(token)),
      openSheet: (link) => {
        const url = this.router.serializeUrl(this.router.createUrlTree(link));
        window.open(url, '_blank', 'noopener');
      },
      viewStatuses: (tokenId) => {
        this.store.select(tokenId);
        this.statusOpen.set(true);
      },
      removeToken: (tokenId) => this.onRemoveToken(tokenId),
      openGmTab: (cell, tab) => {
        this.markerAt.set(cell);
        this.gmTab.set(tab);
        this.gmOpen.set(true);
      },
      summonAt: (cell) => {
        this.summonAt.set(cell);
        this.trayOpen.set(true);
      },
    });
    if (!items.length) return;
    this.menu.set({ at, items });
    // once the anchor has moved to the pointer
    afterNextRender(() => this.menuTrigger()?.openMenu(), { injector: this.injector });
  }

  /**
   * The add-status dialog, from the frame or the right-click menu. It closes with the effect; the
   * status list, when open, follows it as the token changes.
   */
  protected openAddEffect(tokenId: string): void {
    const token = this.store.tokens().get(tokenId);
    if (!token) return;
    this.store.select(tokenId);
    this.addEffectDialog
      .open(token, this.gm(), this.cardFor(token), this.store.characters(), this.store.mine(), {
        encounter: this.store.encounter(),
        tokens: this.store.tokens(),
      })
      .subscribe((result) => {
        if (result) this.store.addEffect(result.target, result.effect);
      });
  }

  protected onProblem(text: string): void {
    // a map that won't load is usually a wrong URL, or a host that doesn't allow CORS
    const fix = this.gm() ? " Fix it in DM tools: the scene's settings." : '';
    this.notifications.openSnackBar(`${text}${fix}`, 'close', { duration: 8000 });
  }
}
