import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { form, FormField, FormRoot, maxLength, pattern, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { scenePaths } from '@ttrpg-ui/features/dnd/vtt/ui';

type Link = DndVttModels.Links.VttSceneLink;
type Players = DndVttModels.Links.DndLinkPlayers;
type Side = DndVttModels.Links.DndLinkSide;

/** A new link, before its first tile is clicked */
export interface DndVttNewLink {
  description: string;
  farSceneId: string;
  farDescription: string;
  players: Players;
  /** a move ending on its tile sends the token through */
  throughOnArrival: boolean;
}

/** One end as the list shows it */
interface EndRow {
  side: Side;
  description: string;
  /** "Here, row 3, column 5", "The Cellar, not placed yet" */
  where: string;
  placed: boolean;
}

interface LinkRow {
  link: Link;
  ends: EndRow[];
  finished: boolean;
}

/** the field values: the far scene's id, or empty for this one */
interface LinkDraft {
  description: string;
  farSceneId: string;
  farDescription: string;
  players: Players;
  throughOnArrival: boolean;
}

const EMPTY: LinkDraft = {
  description: '',
  farSceneId: '',
  farDescription: '',
  players: 'shown',
  throughOnArrival: true,
};

/**
 * DM tools → Areas → Scene links: the scene's links with both ends, what players get, Move an end, Rename and Delete;
 * New asks for this end's description, where it leads, the far end's description and what players get, then the
 * table puts the tool on to click the tiles. The page asks before deleting.
 */
@Component({
  selector: 'lib-dnd-vtt-links-panel',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatTooltipModule,
    NgTemplateOutlet,
  ],
  templateUrl: './dnd-vtt-links-panel.component.html',
  styleUrl: './dnd-vtt-links-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttLinksPanelComponent {
  /** the scene's links (DMs: both ends) */
  readonly links = input<readonly Link[]>([]);
  /** the scene shown */
  readonly sceneId = input<string | null>(null);
  /** the campaign's scenes: where a link can lead, and the far ends' names */
  readonly scenes = input<readonly DndVttModels.Vtt.VttSceneSchema[]>([]);
  readonly busy = input(false);
  /** a link's tile is being picked on the map: the buttons that start one wait */
  readonly placing = input(false);
  readonly create = output<DndVttNewLink>();
  readonly linkChange = output<{ linkId: string; fields: DndVttModels.Links.DndLinkChange }>();
  /** pick a new tile for this end (on its own scene) */
  readonly moveEnd = output<{ linkId: string; end: Side }>();
  readonly remove = output<Link>();

  protected readonly linkIcon = DndVttModels.Links.DND_LINK_ICON;
  protected readonly playerChoices = Object.entries(DndVttModels.Links.LINK_PLAYERS) as [Players, string][];
  private readonly paths = computed(() => scenePaths(this.scenes()));
  /** where a new link can lead besides this scene, by path */
  protected readonly farScenes = computed(() =>
    this.scenes()
      .filter((s) => s.id !== this.sceneId())
      .map((s) => ({ id: s.id, path: this.paths().get(s.id) ?? s.name }))
      .sort((a, b) => a.path.localeCompare(b.path)),
  );
  protected readonly rows = computed<LinkRow[]>(() =>
    this.links().map((link) => ({
      link,
      finished: DndVttModels.Links.linkFinished(link),
      ends: link.ends.map((end) => ({
        side: end.side,
        description: end.description,
        where: this.where(end),
        placed: end.x !== null && end.y !== null,
      })),
    })),
  );

  /** New's form is open */
  protected readonly adding = signal(false);
  /** the link whose descriptions are being changed */
  protected readonly editing = signal<string | null>(null);
  protected readonly draft = signal<LinkDraft>(EMPTY);
  protected readonly linkForm = form(
    this.draft,
    (fields) => {
      for (const field of [fields.description, fields.farDescription]) {
        required(field);
        // blank counts as missing
        pattern(field, /\S/);
        maxLength(field, 200);
      }
    },
    { submission: { action: async () => this.save(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  protected onNew(): void {
    this.editing.set(null);
    this.draft.set(EMPTY);
    this.linkForm().reset();
    this.adding.set(true);
  }

  protected onRename(row: LinkRow): void {
    this.adding.set(false);
    const [near, far] = row.ends;
    this.draft.set({ ...EMPTY, description: near?.description ?? '', farDescription: far?.description ?? '' });
    this.linkForm().reset();
    this.editing.set(row.link.id);
  }

  protected onCancel(): void {
    this.adding.set(false);
    this.editing.set(null);
  }

  private save(): void {
    const draft = this.draft();
    const description = draft.description.trim();
    const farDescription = draft.farDescription.trim();
    const linkId = this.editing();
    if (this.adding()) {
      const farSceneId = draft.farSceneId || this.sceneId();
      const { players, throughOnArrival } = draft;
      if (farSceneId) this.create.emit({ description, farSceneId, farDescription, players, throughOnArrival });
    } else if (linkId) {
      const link = this.links().find((l) => l.id === linkId);
      for (const [end, text] of [
        [0, description],
        [1, farDescription],
      ] as [Side, string][]) {
        if (link?.ends.find((e) => e.side === end)?.description !== text) {
          this.linkChange.emit({ linkId, fields: { end, description: text } });
        }
      }
    }
    this.onCancel();
  }

  private where(end: DndVttModels.Links.VttSceneLinkEnd): string {
    const here = end.scene_id === this.sceneId();
    const scene = here ? 'Here' : (this.scenes().find((s) => s.id === end.scene_id)?.name ?? 'Another scene');
    if (end.x === null || end.y === null) return `${scene}, not placed yet`;
    return `${scene}, row ${end.y + 1}, column ${end.x + 1}`;
  }
}
