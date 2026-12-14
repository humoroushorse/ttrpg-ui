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
import { Cell, VTT_SYSTEM, VttArea, VttContextMenu, VttDrop, VttToken } from '@ttrpg-ui/shared/vtt/models';
import {
  VttAreasBarComponent,
  VttCanvasComponent,
  VttDragBarComponent,
  VttGridFitComponent,
  VttMeasureBarComponent,
  VttPanelDirective,
  VttPanelToggle,
  VttSettingsMenuComponent,
  VTT_TOOL_BUTTONS,
  VttToolAction,
  VttToolButton,
  VTT_TOOLS,
  VttToolbarComponent,
  VttTokenListComponent,
  VttZoom,
} from '@ttrpg-ui/shared/vtt/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import {
  DndVttAddEffectService,
  DndVttAreaDrawBarComponent,
  DndVttCastBarComponent,
  DndVttSpellPickerComponent,
  DndVttSummonBarComponent,
  DndVttAreasPanelComponent,
  DndVttCurtainComponent,
  DndVttLayersPanelComponent,
  DndVttLinkBarComponent,
  DndVttLinksPanelComponent,
  DndVttDownDialogService,
  DndVttActiveSpellsComponent,
  DndVttFrameActionsComponent,
  DndVttFrameCombatComponent,
  DndVttFrameSpellsComponent,
  DndVttGmPanelComponent,
  DndVttInitiativeComponent,
  DndVttMonsterPickerComponent,
  DndVttSavedMarkersComponent,
  DndVttStatBlockComponent,
  DndVttPlayerTrayComponent,
  DndVttSelectionBarComponent,
  DndVttStatusPanelComponent,
  DndVttTokenCardComponent,
  DndVttNewArea,
  sceneTree,
  sheetLink,
} from '@ttrpg-ui/features/dnd/vtt/ui';
import { promptDownedMarkers } from './downed-markers';
import { dropOnTable } from './table-drop';
import { TableAreaPicker } from './table-area-picker';
import { TableAreas } from './table-areas';
import { TableCurtain } from './table-curtain';
import { castTool } from './table-cast.tool';
import { TableCasts } from './table-casts';
import { linkTool } from './table-link.tool';
import { TableLinks } from './table-links';
import { TableWent } from './table-went';
import { TablePlayerView } from './table-player-view';
import { summonTool } from './table-summon.tool';
import { TableSummons } from './table-summons';
import { endsLastInvisible } from './invisible-prompt';
import { areaItem, MenuItem, TableMenuActions, tableMenuItems } from './table-menu';
import { TableGridFit } from './table-grid-fit';
import { TableMeasure } from './table-measure';
import { TableSceneActions } from './table-scene-actions';
import { TableSelection } from './table-selection';
import { ACTIVE_SPELLS, TableTurn } from './table-turn';

/** each zoom button step */
const ZOOM_STEP = 1.25;

/**
 * The campaign's table, the whole tab (the route hides the app's toolbar and sidenav). Players see the
 * scene they're on and follow it; DMs can open another with ?scene= to prepare it.
 */
@Component({
  selector: 'lib-page-dnd-vtt-table',
  imports: [
    DndVttActiveSpellsComponent,
    DndVttFrameActionsComponent,
    DndVttFrameCombatComponent,
    DndVttFrameSpellsComponent,
    DndVttGmPanelComponent,
    DndVttInitiativeComponent,
    DndVttMonsterPickerComponent,
    DndVttSavedMarkersComponent,
    DndVttStatBlockComponent,
    DndVttPlayerTrayComponent,
    DndVttSelectionBarComponent,
    DndVttCurtainComponent,
    DndVttAreaDrawBarComponent,
    DndVttCastBarComponent,
    DndVttSpellPickerComponent,
    DndVttSummonBarComponent,
    DndVttAreasPanelComponent,
    DndVttLayersPanelComponent,
    DndVttLinkBarComponent,
    DndVttLinksPanelComponent,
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
    VttAreasBarComponent,
    VttCanvasComponent,
    VttDragBarComponent,
    VttGridFitComponent,
    VttMeasureBarComponent,
    VttPanelDirective,
    VttSettingsMenuComponent,
    VttToolbarComponent,
    VttTokenListComponent,
  ],
  templateUrl: './page-dnd-vtt-table.component.html',
  styleUrl: './page-dnd-vtt-table.component.scss',
  // one table per tab, gone with the page
  providers: [
    DndVttTableStore,
    TableGridFit,
    TableSceneActions,
    TableSelection,
    TableCurtain,
    TableAreas,
    TableAreaPicker,
    TableMeasure,
    TableCasts,
    TableSummons,
    TableLinks,
    TableWent,
    TablePlayerView,
    TableTurn,
    { provide: VTT_TOOLS, multi: true, useFactory: () => castTool(inject(TableCasts)) },
    { provide: VTT_TOOLS, multi: true, useFactory: () => linkTool(inject(TableLinks)) },
    { provide: VTT_TOOLS, multi: true, useFactory: () => summonTool(inject(TableSummons)) },
  ],
  host: {
    '(window:keydown)':
      'tableCasts.onKey($event); tableSummons.onKey($event); tableLinks.onKey($event); selection.onKey($event); tableMeasure.onKey($event); tableTurn.onKey($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndVttTableComponent {
  /** route param */
  readonly campaignId = input.required<string>();
  /** ?scene=: a DM preparing a scene; absent follows the table */
  readonly scene = input<string | undefined>();

  protected readonly store = inject(DndVttTableStore);
  protected readonly gridFit = inject(TableGridFit);
  protected readonly sceneActions = inject(TableSceneActions);
  protected readonly selection = inject(TableSelection);
  protected readonly curtain = inject(TableCurtain);
  protected readonly tableAreas = inject(TableAreas);
  protected readonly tableMeasure = inject(TableMeasure);
  protected readonly areaPicker = inject(TableAreaPicker);
  protected readonly tableCasts = inject(TableCasts);
  protected readonly tableSummons = inject(TableSummons);
  protected readonly tableLinks = inject(TableLinks);
  protected readonly playerView = inject(TablePlayerView);
  protected readonly tableTurn = inject(TableTurn);
  protected readonly settings = inject(VttSettingsService);
  /** the theme once its stylesheet has loaded, so the canvas reads the new colors, not the old */
  protected readonly appliedTheme = inject(SharedThemeService).getAppliedTheme();
  private readonly notifications = inject(SharedNotificationService);
  private readonly addEffectDialog = inject(DndVttAddEffectService);
  private readonly confirm = inject(SharedConfirmService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly canvas = viewChild(VttCanvasComponent);
  // by name: the DMs' scene picker is a menu trigger too
  private readonly menuTrigger = viewChild<MatMenuTrigger>('tableMenuTrigger');
  private readonly injector = inject(Injector);

  protected readonly gm = computed(() => this.store.role() === 'gm');
  /** DMs: the scene picker on the scene's name, in the tree's order */
  protected readonly sceneRows = computed(() => (this.gm() ? sceneTree(this.store.scenes()) : []));
  /** DMs: where an away token's players are */
  protected readonly sceneNames = computed(() => new Map(this.store.scenes().map((scene) => [scene.id, scene.name])));
  /** what the settings menu lets the viewer show or hide on tokens */
  protected readonly badgeGroups = inject(VTT_SYSTEM).badgeGroups ?? [];
  protected readonly gmOpen = signal(false);
  protected readonly trackerShown = computed(() => !this.settings.hiddenPanels().includes('initiative'));
  /** the toolbar's show/hide buttons: the turn tracker, while there's a fight */
  /** the keyboard's and screen readers' way onto the map; closed until asked for */
  protected readonly tokenListOpen = computed(() => this.settings.openPanels().includes('token-list'));
  /** each viewer's own: hidden until asked for, and offered only when the scene has areas or links they see */
  protected readonly layersOpen = computed(
    () => this.tableLinks.layersOffered() && this.settings.openPanels().includes('layers'),
  );
  protected readonly panelToggles = computed<VttPanelToggle[]>(() => [
    { id: 'token-list', label: 'Token list', icon: 'format_list_bulleted', shown: this.tokenListOpen() },
    ...(this.tableLinks.layersOffered()
      ? [{ id: 'layers', label: 'Layers', icon: 'layers', shown: this.layersOpen() }]
      : []),
    ...(this.store.encounter() || this.store.fightsElsewhere().length
      ? [{ id: 'initiative', label: 'Turn tracker', icon: 'format_list_numbered', shown: this.trackerShown() }]
      : []),
    ...this.tableTurn.panelToggles(),
  ]);
  /** where focus was when the right-click menu opened (a token list row), for when it closes */
  private menuOpener: HTMLElement | null = null;
  protected readonly campaignLink = computed(() =>
    DndCampaignModels.Campaigns.campaignRoute({ id: this.campaignId() }),
  );
  /** a spot picked on the map for the DM's next marker */
  protected readonly markerAt = signal<Cell | null>(null);
  /** which DM tools tab to show */
  protected readonly gmTab = signal(0);
  protected readonly trayOpen = signal(false);
  /** the selected token's status list, beside its frame (its frame's "Statuses") */
  protected readonly statusOpen = signal(false);
  /** whether this player has anything to place */
  protected readonly hasTray = computed(() => {
    const summons = this.store.canSummon() && this.store.mine().length > 0;
    const spells =
      this.store.tableSettings().spell_areas === 'players' ||
      this.tableAreas.spellCasters().length > 0 ||
      this.tableAreas.ownSpellAreas().length > 0;
    return !this.gm() && (this.store.placeable().length > 0 || summons || spells);
  });
  /** the areas and scene links the viewer sees, a drawing, and the bars' keyboard cursors */
  protected readonly areas = computed<VttArea[]>(() => {
    const extra = [
      ...this.tableLinks.mapAreas(),
      this.tableLinks.cursorArea(),
      this.tableMeasure.cursorArea(),
      this.tableCasts.cursorArea(),
      this.tableSummons.cursorArea(),
      ...this.tableCasts.markAreas(),
    ].filter((a) => a !== null);
    return extra.length ? [...this.tableAreas.mapAreas(), ...extra] : this.tableAreas.mapAreas();
  });
  /** the toolbar's tools: the built-in ones, and Areas after Measure for whoever may move an area */
  protected readonly toolButtons = computed<readonly VttToolButton[]>(() => {
    if (!this.areaPicker.offered()) return VTT_TOOL_BUTTONS;
    const at = VTT_TOOL_BUTTONS.findIndex((t) => t.id === 'measure') + 1;
    const areas: VttToolButton = { id: 'areas', label: 'Areas: pick and move', icon: 'texture' };
    return [...VTT_TOOL_BUTTONS.slice(0, at), areas, ...VTT_TOOL_BUTTONS.slice(at)];
  });
  /** DMs: the measures others keep on the scene, which they may clear */
  protected readonly clearableMeasures = computed(() =>
    this.gm() ? this.store.measures().filter((m) => !m.live) : [],
  );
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
    // the scene asked for with ?scene= is gone (deleted, or never there) and the table fell back to the
    // current one: the URL follows, so a reload doesn't ask for it again
    effect(() => {
      // after a load, so the first one (asked for by the URL) isn't mistaken for a fallback
      const fellBack = this.store.status() === 'ready' && this.store.requestedSceneId() === null;
      if (fellBack && untracked(this.scene) !== undefined) untracked(() => this.sceneActions.open(null));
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
      untracked(() => {
        this.store.loadCharacters();
        // DMs: names for where an away token's players are
        if (this.gm()) this.store.loadScenes();
      });
    });
    // the DM's lists, fresh each time the panel opens
    effect(() => {
      if (!this.gmOpen() || !this.gm()) return;
      untracked(() => {
        this.store.loadScenes();
        this.store.loadCharacters();
        this.store.loadMembers();
        this.store.loadSavedMarkers();
      });
    });
  }

  protected onZoom(zoom: VttZoom): void {
    const canvas = this.canvas();
    if (!canvas) return;
    if (zoom === 'fit') canvas.fit();
    else canvas.zoomBy(zoom === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP);
  }

  /** the selected character's card, once loaded (a marker has none) */
  protected cardFor(token: VttToken<DndVttModels.Vtt.DndTokenData>): DndVttModels.Vtt.VttCharacterCardSchema | null {
    const card = this.store.card();
    return token.data.characterId && card?.character_id === token.data.characterId ? card : null;
  }

  /** Clear all in the status list (it asked first): one remove each, as its own Remove does */
  protected onClearEffects(target: DndVttModels.Vtt.DndPlayTarget, effects: readonly { id: string }[]): void {
    this.onRemoveEffects(
      target,
      effects.map((effect) => effect.id),
    );
  }

  /** Remove in the status list; the last Invisible off a monster only the DMs see asks whether to show it */
  protected onRemoveEffects(target: DndVttModels.Vtt.DndPlayTarget, effectIds: readonly string[]): void {
    const token = 'token_id' in target ? this.store.tokens().get(target.token_id) : undefined;
    const ask = this.gm() && !!token && endsLastInvisible(token, effectIds);
    for (const id of effectIds) this.store.removeEffect(target, id);
    if (!ask || !token) return;
    this.confirm
      .ask({
        title: `Show ${token.name || 'it'} to the players?`,
        message: "It's no longer invisible, but it stays hidden from the players until you show it.",
        confirm: 'Show',
        cancel: 'Keep hidden',
      })
      .subscribe((yes) => yes && this.store.setVisibility(token.id, 'everyone'));
  }

  protected onRemoveToken(tokenId: string): void {
    this.store.select(null);
    this.store.removeToken(tokenId);
  }

  protected onToolAction(action: VttToolAction): void {
    if (action.name === 'cells.stroke' && this.tableAreas.drawing()) {
      this.tableAreas.onStroke(action.payload as Cell[]);
      return;
    }
    if (action.name === 'areas.select') {
      this.areaPicker.pick(action.payload as string | null);
      return;
    }
    if (action.name === 'areas.move') {
      const { areaId, dx, dy } = action.payload as { areaId: string; dx: number; dy: number };
      this.areaPicker.move(areaId, dx, dy);
      return;
    }
    if (action.name === 'cells.shape' && this.tableAreas.drawing()) {
      const { cells, mark } = action.payload as { cells: Cell[]; mark: boolean };
      this.tableAreas.onShape(cells, mark);
      return;
    }
    this.gridFit.onToolAction(action);
  }

  protected onFitGrid(): void {
    if (this.gridFit.start()) this.gmOpen.set(false);
  }

  /** a new area, or one redrawn: DM tools closes, so the map is free to draw on */
  protected onDrawArea(area: DndVttNewArea | string): void {
    this.gmOpen.set(false);
    if (typeof area === 'string') this.tableAreas.redraw(area);
    else this.tableAreas.start(area);
  }
  /** The arrival zone drawn, or redrawn: an area of its own kind */
  protected onDrawZone(): void {
    const zone = this.store.areas().find((area) => area.kind === 'arrival');
    this.onDrawArea(zone ? zone.id : { kind: 'arrival', name: 'Arrival zone', description: null });
  }
  protected onRemoveArea(area: DndVttModels.Areas.VttAreaSchema): void {
    this.confirm
      .ask({
        title: `Delete ${area.name}?`,
        message: 'Its cells are no longer marked, for anyone.',
        confirm: 'Delete',
        danger: true,
      })
      .subscribe((yes) => yes && this.store.removeArea(area.id));
  }
  /** the Areas bar's Enter, Delete and Shift + F10 on the area picked; Enter on a cast picks the cast up again */
  protected onRedrawPicked(): void {
    const area = this.areaPicker.picked();
    if (!area || !this.areaPicker.movable().has(area.id)) return;
    if (area.shape && area.spell_id) this.tableCasts.edit(area);
    else this.onDrawArea(area.id);
  }
  /** the cast bar's Remove, on a cast being changed */
  protected onRemoveCast(): void {
    const area = this.store.areas().find((a) => a.id === this.tableCasts.casting()?.areaId);
    this.tableCasts.cancel();
    if (area) this.onRemoveArea(area);
  }
  protected onRemovePicked(): void {
    const area = this.areaPicker.picked();
    if (area && this.areaPicker.movable().has(area.id)) this.onRemoveArea(area);
  }
  protected onPickedMenu(client: { x: number; y: number }): void {
    const area = this.areaPicker.picked();
    if (area) this.onAreaMenu(area.id, client);
  }
  protected onRemoveSavedMarker(marker: DndVttModels.Vtt.VttSavedMarkerSchema): void {
    this.confirm
      .ask({
        title: `Delete ${marker.name}?`,
        message: 'It goes from the saved markers. Those already placed stay.',
        confirm: 'Delete',
        danger: true,
      })
      .subscribe((yes) => yes && this.store.deleteSavedMarker(marker.id));
  }
  protected onClearArrival(): void {
    const zone = this.store.areas().find((area) => area.kind === 'arrival');
    if (zone) this.store.removeArea(zone.id);
  }
  /** Something from a tray or DM tools dropped on the map */
  protected onDrop(drop: VttDrop): void {
    dropOnTable(drop, this.store, this.gm(), this.tableSummons);
  }

  /** A right-click on the map: what can be done there, in a menu at the pointer */
  protected onPanelShown(id: string, shown: boolean): void {
    if (id === 'token-list' || id === 'layers' || id === ACTIVE_SPELLS) this.settings.setPanelOpen(id, shown);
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

  /** An area's or a link's menu from Layers (Shift + F10): what the right-click menu offers for it */
  protected onAreaMenu(areaId: string, client: { x: number; y: number }): void {
    const area = this.store.areas().find((a) => a.id === areaId);
    const [y, x] = area?.cells[0] ?? [0, 0];
    const item = area ? areaItem(area, this.store, this.gm(), this.menuActions()) : this.tableLinks.menuItem(areaId);
    if (!item) return;
    this.menuOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.menu.set({ at: { cell: { x, y }, tokenId: null, client }, items: [item] });
    afterNextRender(() => this.menuTrigger()?.openMenu(), { injector: this.injector });
  }

  protected onContextMenu(at: VttContextMenu): void {
    this.menuOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const items = tableMenuItems(at, this.store, this.gm(), this.menuActions());
    if (!items.length) return;
    this.menu.set({ at, items });
    // once the anchor has moved to the pointer
    afterNextRender(() => this.menuTrigger()?.openMenu(), { injector: this.injector });
  }

  private menuActions(): TableMenuActions {
    return {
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
      summonCreature: (cell) => this.tableSummons.startCreature(cell),
      breakFree: (tokenId) => this.tableSummons.breakFree(tokenId),
      redrawArea: (areaId) => this.onDrawArea(areaId),
      editCast: (area) => this.tableCasts.edit(area),
      removeArea: (area) => this.onRemoveArea(area),
      linksAt: (cell) => this.tableLinks.menuItems(cell),
      passagesOf: (token) => this.tableLinks.passageItems(token),
    };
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
