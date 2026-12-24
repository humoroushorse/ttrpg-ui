import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  linkedSignal,
  output,
  untracked,
} from '@angular/core';
import { form, FormField, FormRoot, max, maxLength, min, pattern, required, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSliderModule } from '@angular/material/slider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { scenePaths } from '@ttrpg-ui/features/dnd/vtt/ui';

type Scene = DndVttModels.Vtt.VttSceneSchema;
type Fields = DndVttModels.Vtt.VttSceneFields;

/** At most this many copies of a map (the API's limit) */
const MAX_MAP_COPIES = 5;
const HTTP_URL = /^https?:\/\/\S+$/i;

interface Settings {
  name: string;
  parentId: string | null;
  /** one URL per line */
  mapUrls: string;
  gridType: DndVttModels.Vtt.DndVttGridType;
  cellPx: number | null;
  widthCells: number | null;
  heightCells: number | null;
  offsetX: number | null;
  offsetY: number | null;
  /** what a cell is worth, in gridUnits */
  gridDistance: number | null;
  gridUnits: string;
  gridColor: string;
  /** 0 to 1 */
  gridOpacity: number;
  tokenReveal: DndVttModels.Vtt.DndTokenReveal;
}

function settingsOf(scene: Scene): Settings {
  return {
    name: scene.name,
    parentId: scene.parent_id,
    mapUrls: scene.background_sources.map((b) => b.url).join('\n'),
    gridType: scene.grid_type,
    cellPx: scene.cell_px,
    widthCells: scene.width_cells,
    heightCells: scene.height_cells,
    offsetX: scene.grid_offset_x,
    offsetY: scene.grid_offset_y,
    gridDistance: scene.grid_distance,
    gridUnits: scene.grid_units,
    gridColor: scene.settings.grid_color,
    gridOpacity: scene.settings.grid_opacity,
    tokenReveal: scene.settings.token_reveal,
  };
}

/** The map's copies, one per line: blank lines skipped */
function urlLines(text: string): string[] {
  return text
    .split('\n')
    .map((u) => u.trim())
    .filter((u) => u !== '');
}

/** The scene and every scene under it, which can't become its parent */
function subtree(scenes: readonly Scene[], rootId: string): Set<string> {
  const ids = new Set([rootId]);
  for (let grew = true; grew;) {
    grew = false;
    for (const s of scenes) {
      if (s.parent_id && ids.has(s.parent_id) && !ids.has(s.id)) {
        ids.add(s.id);
        grew = true;
      }
    }
  }
  return ids;
}

/**
 * A scene's settings after it's made (DMs): name and place in the tree, the map's copies, the grid and
 * what players see of hostile markers. Saving sends only what changed; Delete moves it to Recently
 * deleted. Save stays clickable: it shows what's wrong, or that nothing changed.
 */
@Component({
  selector: 'lib-dnd-vtt-scene-settings',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatSliderModule,
    MatTooltipModule,
  ],
  templateUrl: './dnd-vtt-scene-settings.component.html',
  styleUrl: './dnd-vtt-scene-settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttSceneSettingsComponent {
  readonly scene = input.required<Scene>();
  /** the campaign's live scenes, for its place in the tree */
  readonly scenes = input<readonly Scene[]>([]);
  /** everyone's on it, so it can't be deleted */
  readonly active = input(false);
  readonly busy = input(false);

  readonly save = output<Fields>();
  readonly deleteScene = output<void>();
  readonly dismiss = output<void>();

  /** the scene's, and again whenever a new copy of it comes in (after saving) */
  protected readonly settings = linkedSignal(() => settingsOf(this.scene()));
  protected readonly settingsForm = form(
    this.settings,
    (settings) => {
      required(settings.name);
      // blank counts as missing
      pattern(settings.name, /\S/);
      maxLength(settings.name, 200);
      validate(settings.mapUrls, ({ value }) => {
        const urls = urlLines(value());
        const valid = urls.length <= MAX_MAP_COPIES && urls.every((u) => HTTP_URL.test(u));
        return valid ? undefined : { kind: 'mapUrls' };
      });
      required(settings.cellPx);
      min(settings.cellPx, 8);
      max(settings.cellPx, 1024);
      required(settings.widthCells);
      SharedFormRules.wholeNumber(settings.widthCells, { min: 1, max: 500 });
      required(settings.heightCells);
      SharedFormRules.wholeNumber(settings.heightCells, { min: 1, max: 500 });
      required(settings.offsetX);
      min(settings.offsetX, -100_000);
      max(settings.offsetX, 100_000);
      required(settings.offsetY);
      min(settings.offsetY, -100_000);
      max(settings.offsetY, 100_000);
      required(settings.gridDistance);
      validate(settings.gridDistance, ({ value }) => {
        const distance = value();
        return distance === null || distance > 0 ? undefined : { kind: 'positive' };
      });
      required(settings.gridUnits);
      pattern(settings.gridUnits, /\S/);
      maxLength(settings.gridUnits, 10);
    },
    { submission: { action: async () => this.saveChanges(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );
  /** said after Save with nothing changed; gone at the next edit */
  protected readonly note = linkedSignal<Settings, string | null>({ source: this.settings, computation: () => null });

  /** where it can go in the tree: anywhere but under itself */
  protected readonly parents = computed(() => {
    const scenes = this.scenes();
    const mine = subtree(scenes, this.scene().id);
    const paths = scenePaths(scenes);
    return scenes
      .filter((s) => !mine.has(s.id))
      .map((s) => ({ id: s.id, path: paths.get(s.id) ?? s.name }))
      .sort((a, b) => a.path.localeCompare(b.path));
  });

  protected readonly percent = (value: number) => `${Math.round(value * 100)}%`;
  protected readonly deleteHint = 'To Recently deleted, with the scenes inside it and their tokens';

  constructor() {
    // a new copy of the scene starts the fields over, untouched
    effect(() => {
      this.scene();
      untracked(() => this.settingsForm().reset());
    });
  }

  /** what's different from the scene (the form is valid, so its numbers are there) */
  private changes(): Fields {
    const scene = this.scene();
    const v = this.settings();
    const changed: Fields = {};
    const name = v.name.trim();
    if (name !== scene.name) changed.name = name;
    if (v.parentId !== scene.parent_id) changed.parent_id = v.parentId;
    const urls = urlLines(v.mapUrls);
    if (urls.join('\n') !== scene.background_sources.map((b) => b.url).join('\n')) {
      // a copy that's still there keeps its type
      const types = new Map(scene.background_sources.map((b) => [b.url, b.type]));
      changed.background_sources = urls.map((url) => {
        const type = types.get(url);
        return type ? { url, type } : { url };
      });
    }
    if (v.gridType !== scene.grid_type) changed.grid_type = v.gridType;
    const numbers = [
      ['width_cells', v.widthCells, scene.width_cells],
      ['height_cells', v.heightCells, scene.height_cells],
      ['cell_px', v.cellPx, scene.cell_px],
      ['grid_offset_x', v.offsetX, scene.grid_offset_x],
      ['grid_offset_y', v.offsetY, scene.grid_offset_y],
      ['grid_distance', v.gridDistance, scene.grid_distance],
    ] as const;
    for (const [key, now, was] of numbers) {
      if (now !== null && now !== was) changed[key] = now;
    }
    const units = v.gridUnits.trim();
    if (units !== scene.grid_units) changed.grid_units = units;
    const sceneSettings: Partial<DndVttModels.Vtt.VttSceneSettingsSchema> = {};
    if (v.gridColor.toLowerCase() !== scene.settings.grid_color.toLowerCase()) sceneSettings.grid_color = v.gridColor;
    if (v.gridOpacity !== scene.settings.grid_opacity) sceneSettings.grid_opacity = v.gridOpacity;
    if (v.tokenReveal !== scene.settings.token_reveal) sceneSettings.token_reveal = v.tokenReveal;
    if (Object.keys(sceneSettings).length) changed.settings = sceneSettings;
    return changed;
  }

  private saveChanges(): void {
    if (this.busy()) return;
    const changes = this.changes();
    if (Object.keys(changes).length) this.save.emit(changes);
    else this.note.set('Nothing changed.');
  }
}
