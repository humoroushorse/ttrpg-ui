import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { disabled, form, FormField, FormRoot, max, maxLength, min, pattern, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DndVttRestPartyComponent } from '../rest-party/dnd-vtt-rest-party.component';
import { DndVttAreasPanelComponent, type DndVttNewArea } from '@ttrpg-ui/features/dnd/table-panels/ui';
import { DndVttSceneSettingsComponent } from '../scene-settings/dnd-vtt-scene-settings.component';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { Cell, VTT_DRAG_TYPE, vttDragSizeType } from '@ttrpg-ui/shared/vtt/models';
import { countCells } from '@ttrpg-ui/shared/vtt/util';
import { VttPanelFrameComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { scenePaths, sceneTree } from '@ttrpg-ui/features/dnd/vtt/ui';
import { SharedDatePipe } from '@ttrpg-ui/shared/date/util';

type Scene = DndVttModels.Vtt.VttSceneSchema;

/** empty, or an http(s) URL */
const MAP_URL = /^\s*(https?:\/\/\S+)?\s*$/i;

interface NewScene {
  name: string;
  widthCells: number | null;
  heightCells: number | null;
  mapUrl: string;
  cellPx: number | null;
  gridType: DndVttModels.Vtt.DndVttGridType;
}

interface NewMarker {
  name: string;
  disposition: DndVttModels.Vtt.DndDisposition;
  sizeCells: number;
  hidden: boolean;
  controllerCharacterId: string | null;
}

/**
 * What the DM does at the table: open a scene (only for them) or show it to everyone, make a scene,
 * place tokens, and move players between scenes (a split party). The tree is DM-only: its names would
 * spoil places players haven't found.
 */
@Component({
  selector: 'lib-dnd-vtt-gm-panel',
  imports: [
    VttPanelFrameComponent,
    DndVttAreasPanelComponent,
    DndVttRestPartyComponent,
    SharedDatePipe,
    DndVttSceneSettingsComponent,
    FormField,
    FormRoot,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatTabsModule,
    MatTooltipModule,
    TitleCasePipe,
  ],
  templateUrl: './dnd-vtt-gm-panel.component.html',
  styleUrl: './dnd-vtt-gm-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttGmPanelComponent {
  readonly scenes = input<readonly Scene[]>([]);
  readonly activeSceneId = input<string | null>(null);
  /** the scene this tab shows */
  readonly currentSceneId = input<string | null>(null);
  /** whether this tab follows the scene everyone's on (no ?scene=) */
  readonly following = input(true);
  readonly characters = input<readonly DndCampaignModels.Campaigns.CampaignCharacter[]>([]);
  readonly members = input<readonly DndCampaignModels.Campaigns.CampaignMember[]>([]);
  /** players moved off the scene everyone's on: user id → scene id */
  readonly memberScenes = input<ReadonlyMap<string, string>>(new Map());
  /** characters with a token on the scene shown */
  readonly placed = input<ReadonlySet<string>>(new Set());
  /** the scene shown's arrival zone */
  readonly arrivalArea = input<DndVttModels.Areas.VttAreaSchema | null>(null);
  protected readonly arrivalCells = computed(() => countCells(this.arrivalArea()?.cells ?? []));
  /** who a spell area the DM draws can be cast by: any of the campaign's characters */
  protected readonly casters = computed(() => this.characters().map((c) => ({ id: c.id, name: c.name })));
  readonly tableSettings = input<DndVttModels.Vtt.VttTableSettingsSchema>(DndVttModels.Vtt.DND_TABLE_SETTINGS_DEFAULT);
  /** a spot picked on the map (right-click "Marker here"): the next marker goes there */
  readonly markerAt = input<Cell | null>(null);
  /** the tab to show: 0 scenes, 1 tokens, 2 monsters, 3 players; it changes when the page asks for another */
  readonly openTab = input(0);
  /** once opened: scenes newest first, and how long they're kept */
  readonly recentlyDeleted = input<DndVttModels.Vtt.VttTrashSchema | null>(null);
  readonly busy = input(false);
  /** the scene's areas, and whether one is being drawn */
  readonly areas = input<readonly DndVttModels.Areas.VttAreaSchema[]>([]);
  readonly drawingArea = input(false);
  /** whether the scene shown has a map loaded, so its grid can be fitted to it */
  readonly hasMap = input(false);

  readonly openScene = output<string | null>();
  readonly activateScene = output<string>();
  readonly createScene = output<DndVttModels.Vtt.VttSceneFields>();
  readonly addCharacter = output<string>();
  readonly addMarker = output<DndVttModels.Vtt.DndMarkerFields>();
  /** a player to a scene (split party); null: back with everyone */
  readonly moveMember = output<{ userId: string; sceneId: string | null }>();
  readonly fitGrid = output<void>();
  /** the scene shown: where its tokens are now becomes its start */
  readonly saveStart = output<void>();
  /** the scene shown: back to its start */
  readonly resetToStart = output<void>();
  readonly updateScene = output<{ id: string; fields: DndVttModels.Vtt.VttSceneFields }>();
  readonly deleteScene = output<Scene>();
  readonly copyScene = output<Scene>();
  readonly openRecentlyDeleted = output<void>();
  readonly restoreScene = output<string>();
  readonly placeParty = output<void>();
  /** pick the arrival zone's cells on the map */
  readonly drawArrivalZone = output<void>();
  readonly clearArrivalZone = output<void>();
  readonly clearMarkerAt = output<void>();
  readonly updateTableSettings = output<Partial<DndVttModels.Vtt.VttTableSettingsSchema>>();
  readonly restParty = output<{ kind: DndVttModels.Spells.DndRest; characterIds: string[] }>();
  readonly dismiss = output<void>();
  readonly createArea = output<DndVttNewArea>();
  readonly changeArea = output<{ areaId: string; fields: DndVttModels.Areas.DndAreaFields }>();
  readonly redrawArea = output<string>();
  readonly removeArea = output<string>();

  protected readonly tab = linkedSignal(() => this.openTab());

  /** the scene whose settings are open */
  protected readonly editingId = signal<string | null>(null);
  /** null when it's gone (deleted by another DM) */
  protected readonly editing = computed(() => this.scenes().find((s) => s.id === this.editingId()) ?? null);
  protected readonly recentlyDeletedOpen = signal(false);
  /**
   * By when each was deleted: a subtree deleted together shares the time, so each group is restored from
   * its top scene
   */
  protected readonly recentlyDeletedGroups = computed(() => {
    const groups = new Map<string, Scene[]>();
    for (const s of this.recentlyDeleted()?.entities ?? []) {
      const at = s.deleted_at ?? '';
      groups.set(at, [...(groups.get(at) ?? []), s]);
    }
    return [...groups].map(([deletedAt, scenes]) => {
      const ids = new Set(scenes.map((s) => s.id));
      const roots = scenes.filter((s) => !s.parent_id || !ids.has(s.parent_id));
      return { deletedAt, roots, inside: scenes.length - roots.length };
    });
  });

  protected readonly tree = computed(() => sceneTree(this.scenes()));
  /** the scene this tab shows, as the scene list has it (with its start layout's date) */
  protected readonly shown = computed(() => this.scenes().find((s) => s.id === this.currentSceneId()) ?? null);
  protected readonly activeName = computed(
    () => this.scenes().find((s) => s.id === this.activeSceneId())?.name ?? null,
  );
  /** where a player can be sent besides with everyone, by their place in the tree */
  protected readonly elsewhere = computed(() => {
    const paths = scenePaths(this.scenes());
    return this.tree()
      .filter((row) => row.scene.id !== this.activeSceneId())
      .map((row) => ({ id: row.scene.id, path: paths.get(row.scene.id) ?? row.scene.name }));
  });
  /** the campaign's players, each with the scene a DM moved them to (null: with everyone) */
  protected readonly players = computed(() =>
    this.members()
      .filter((m) => m.role === 'player')
      .map((member) => ({ member, sceneId: this.memberScenes().get(member.user_id) ?? null })),
  );
  /** how many players were moved to each scene */
  protected readonly splitCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const sceneId of this.memberScenes().values()) counts.set(sceneId, (counts.get(sceneId) ?? 0) + 1);
    return counts;
  });
  protected readonly sizes = DndVttModels.Vtt.DND_TOKEN_SIZES;
  protected readonly dispositions: DndVttModels.Vtt.DndDisposition[] = ['hostile', 'neutral', 'friendly', 'party'];

  protected readonly newScene = signal<NewScene>({
    name: '',
    widthCells: 20,
    heightCells: 15,
    mapUrl: '',
    cellPx: 70,
    gridType: 'square',
  });
  protected readonly sceneForm = form(
    this.newScene,
    (scene) => {
      required(scene.name);
      // blank counts as missing
      pattern(scene.name, /\S/);
      maxLength(scene.name, 200);
      required(scene.widthCells);
      SharedFormRules.wholeNumber(scene.widthCells, { min: 1, max: 500 });
      required(scene.heightCells);
      SharedFormRules.wholeNumber(scene.heightCells, { min: 1, max: 500 });
      pattern(scene.mapUrl, MAP_URL);
      required(scene.cellPx);
      min(scene.cellPx, 8);
      max(scene.cellPx, 1024);
    },
    { submission: { action: async () => this.makeScene(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  protected readonly newMarker = signal<NewMarker>({
    name: '',
    disposition: 'hostile',
    sizeCells: 1,
    hidden: false,
    controllerCharacterId: null,
  });
  protected readonly markerForm = form(
    this.newMarker,
    (marker) => {
      required(marker.name);
      // blank counts as missing
      pattern(marker.name, /\S/);
      maxLength(marker.name, 200);
    },
    { submission: { action: async () => this.placeMarker(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  /** what the server last said, until changed here; another setting changing leaves it */
  protected readonly summonsCap = linkedSignal<number, { perCharacter: number | null }>({
    source: () => this.tableSettings().summons_per_character,
    computation: (perCharacter) => ({ perCharacter }),
  });
  protected readonly summonsCapForm = form(this.summonsCap, (cap) => {
    required(cap.perCharacter);
    SharedFormRules.wholeNumber(cap.perCharacter, { min: 1, max: 20 });
    disabled(cap.perCharacter, { when: () => this.busy() || this.tableSettings().summons !== 'players' });
  });

  private makeScene(): void {
    if (this.busy()) return;
    const values = this.newScene();
    const url = values.mapUrl.trim();
    this.createScene.emit({
      name: values.name.trim(),
      width_cells: values.widthCells ?? 20,
      height_cells: values.heightCells ?? 15,
      cell_px: values.cellPx ?? 70,
      grid_type: values.gridType,
      background_sources: url ? [{ url }] : [],
    });
    // ready for the next one: the grid stays
    this.newScene.update((scene) => ({ ...scene, name: '', mapUrl: '' }));
    this.sceneForm().reset();
  }

  protected onToggleRecentlyDeleted(): void {
    this.recentlyDeletedOpen.set(!this.recentlyDeletedOpen());
    if (this.recentlyDeletedOpen()) this.openRecentlyDeleted.emit();
  }

  /** showing the active scene again brings everyone moved elsewhere back to it */
  protected onEveryoneBack(): void {
    const active = this.activeSceneId();
    if (active) this.activateScene.emit(active);
  }

  private placeMarker(): void {
    if (this.busy()) return;
    const { name, disposition, sizeCells, hidden, controllerCharacterId } = this.newMarker();
    this.addMarker.emit({
      name: name.trim(),
      disposition,
      sizeCells,
      hidden,
      controllerCharacterId,
      at: this.markerAt(),
    });
    // the fields stay for the next one; the spot picked on the map was for this one
    this.clearMarkerAt.emit();
  }

  /** A character dragged from the list onto the map: the canvas hands this back on the drop */
  protected onDragStart(event: DragEvent, characterId: string): void {
    const data = event.dataTransfer;
    if (!data) return;
    const drag: DndVttModels.Vtt.DndTrayDrag = { kind: 'character', characterId };
    data.setData(VTT_DRAG_TYPE, JSON.stringify(drag));
    data.setData(vttDragSizeType(1), '');
    data.effectAllowed = 'copy';
  }

  /** sent once the field is left or Enter is pressed, and only when it's valid */
  protected onSummonsCap(): void {
    const field = this.summonsCapForm.perCharacter();
    field.markAsTouched();
    const value = field.value();
    if (!field.valid() || value === null) return;
    this.updateTableSettings.emit({ summons_per_character: value });
  }
}
