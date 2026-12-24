import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { disabled, form, FormField, FormRoot, maxLength, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Observable, of } from 'rxjs';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { scenePaths } from '../scene-tree/scene-tree';

type Scene = DndVttModels.Vtt.VttSceneSchema;
type Campaign = DndVttModels.SceneCopy.DndCopyCampaign;

export interface DndVttCopySceneData {
  scene: Scene;
  campaign: Campaign;
  /** this campaign's scenes */
  scenes: readonly Scene[];
  /** the other campaigns the DM runs */
  otherCampaigns: Observable<Campaign[]>;
  scenesOf: (campaignId: string) => Observable<Scene[]>;
}

export interface DndVttCopySceneChoice {
  body: DndVttModels.SceneCopy.VttSceneCopy;
  campaign: Campaign;
}

interface CopyFields {
  name: string;
  campaignId: string;
  parentId: string | null;
  markers: DndVttModels.SceneCopy.DndCopyMarkers;
  withChildren: boolean;
  areas: boolean;
  spellAreas: boolean;
  links: boolean;
}

/** Copy scene: its name, where it goes, and what comes with it */
@Component({
  selector: 'lib-dnd-vtt-copy-scene-dialog',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatDialogModule,
    MatInputModule,
    MatSelectModule,
    SharedDialogHeaderComponent,
  ],
  templateUrl: './dnd-vtt-copy-scene-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttCopySceneDialogComponent {
  protected readonly data = inject<DndVttCopySceneData>(MAT_DIALOG_DATA);
  private readonly dialogRef =
    inject<MatDialogRef<DndVttCopySceneDialogComponent, DndVttCopySceneChoice>>(MatDialogRef);
  protected readonly hasStart = this.data.scene.start_saved_at !== null;
  protected readonly hasInside = this.data.scenes.some((s) => s.parent_id === this.data.scene.id);
  protected readonly fields = signal<CopyFields>({
    name: `${this.data.scene.name} (copy)`,
    campaignId: this.data.campaign.id,
    parentId: this.data.scene.parent_id,
    markers: this.hasStart ? 'start' : 'current',
    withChildren: true,
    areas: true,
    spellAreas: false,
    links: true,
  });
  protected readonly copyForm = form(
    this.fields,
    (copy) => {
      required(copy.name);
      maxLength(copy.name, 200);
      disabled(copy.spellAreas, { when: () => !this.here() });
    },
    { submission: { action: async () => this.choose(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );
  private readonly others = toSignal(this.data.otherCampaigns, { initialValue: [] as Campaign[] });
  protected readonly campaigns = computed(() => [this.data.campaign, ...this.others()]);
  /** the copy stays in this campaign */
  protected readonly here = computed(() => this.copyForm.campaignId().value() === this.data.campaign.id);
  private readonly thereScenes = rxResource({
    params: () => (this.here() ? null : this.copyForm.campaignId().value()),
    stream: ({ params }) => (params ? this.data.scenesOf(params) : of([] as Scene[])),
  });
  protected readonly markersHint = computed(() =>
    [
      "Character tokens stay behind: they're the campaign's.",
      this.hasStart ? '' : 'It has no start saved.',
      this.here() ? '' : 'Markers a character controls lose it there.',
    ]
      .filter(Boolean)
      .join(' '),
  );
  /** where it can go in the chosen campaign, by path */
  protected readonly parents = computed(() => {
    const scenes = this.here() ? this.data.scenes : (this.thereScenes.value() ?? []);
    const paths = scenePaths(scenes);
    return scenes
      .map((s) => ({ id: s.id, path: paths.get(s.id) ?? s.name }))
      .sort((a, b) => a.path.localeCompare(b.path));
  });
  constructor() {
    // another campaign: the top level of its tree, and no spell areas (their casters are this campaign's)
    effect(() => {
      const here = this.here();
      untracked(() =>
        this.fields.update((fields) => ({
          ...fields,
          parentId: here ? this.data.scene.parent_id : null,
          spellAreas: here && fields.spellAreas,
        })),
      );
    });
  }
  private choose(): void {
    const v = this.fields();
    const campaign = this.campaigns().find((c) => c.id === v.campaignId) ?? this.data.campaign;
    this.dialogRef.close({
      campaign,
      body: {
        name: v.name.trim(),
        ...(this.here() ? {} : { campaign_id: v.campaignId }),
        parent_id: v.parentId,
        markers: v.markers,
        with_children: this.hasInside && v.withChildren,
        areas: v.areas,
        spell_areas: this.here() && v.spellAreas,
        links: v.links,
      },
    });
  }
}

@Injectable({ providedIn: 'root' })
export class DndVttCopySceneDialogService {
  private readonly dialog = inject(MatDialog);
  /** Closes with what to copy where; undefined when cancelled */
  open(data: DndVttCopySceneData): Observable<DndVttCopySceneChoice | undefined> {
    return this.dialog
      .open<DndVttCopySceneDialogComponent, DndVttCopySceneData, DndVttCopySceneChoice>(
        DndVttCopySceneDialogComponent,
        {
          data,
          width: '32rem',
          maxWidth: '95vw',
        },
      )
      .afterClosed();
  }
}
