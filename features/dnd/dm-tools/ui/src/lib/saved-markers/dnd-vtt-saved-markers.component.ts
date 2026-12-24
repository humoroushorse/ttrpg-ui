import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { form, FormField, FormRoot, maxLength, pattern, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { Cell, VTT_DRAG_TYPE, vttDragSizeType } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Saved = DndVttModels.Vtt.VttSavedMarkerSchema;

interface SavedForm {
  name: string;
  disposition: DndVttModels.Vtt.DndDisposition;
  sizeCells: number;
  hidden: boolean;
  hpMax: number | null;
  armorClass: number | null;
}

const BLANK: SavedForm = {
  name: '',
  disposition: 'hostile',
  sizeCells: 1,
  hidden: false,
  hpMax: null,
  armorClass: null,
};

/**
 * DM tools' saved markers: a goblin, a boss or a trap set up once (here, or Save as marker on a marker's menu) and
 * placed again in any scene, as copies. Place puts count of one on the map (at the spot picked, else the nearest
 * free one to the middle); dragging a row puts them where it's dropped. Hostile ones are numbered as they're placed.
 */
@Component({
  selector: 'lib-dnd-vtt-saved-markers',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatTooltipModule,
    TitleCasePipe,
  ],
  templateUrl: './dnd-vtt-saved-markers.component.html',
  styleUrl: './dnd-vtt-saved-markers.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttSavedMarkersComponent {
  readonly markers = input<readonly Saved[]>([]);
  readonly busy = input(false);
  /** a spot picked on the map for the next one placed */
  readonly placeAt = input<Cell | null>(null);
  readonly place = output<{ markerId: string; count: number }>();
  readonly markerCreate = output<DndVttModels.Vtt.VttSavedMarkerInput>();
  readonly markerUpdate = output<{ markerId: string; changes: DndVttModels.Vtt.VttSavedMarkerInput }>();
  /** the page asks first */
  readonly markerRemove = output<Saved>();
  readonly clearPlaceAt = output<void>();
  protected readonly dispositions: DndVttModels.Vtt.DndDisposition[] = ['hostile', 'neutral', 'friendly', 'party'];
  protected readonly sizes = DndVttModels.Vtt.DND_TOKEN_SIZES;
  /** the one the form changes; null: the form makes a new one */
  protected readonly editing = signal<Saved | null>(null);
  protected readonly formTitle = computed(() => {
    const editing = this.editing();
    return editing ? `Change ${editing.name}` : 'New saved marker';
  });
  private readonly placing = signal<{ count: number | null }>({ count: 1 });
  protected readonly countForm = form(this.placing, (placing) => {
    required(placing.count);
    SharedFormRules.wholeNumber(placing.count, { min: 1, max: 20 });
  });
  private readonly marker = signal<SavedForm>({ ...BLANK });
  protected readonly markerForm = form(
    this.marker,
    (marker) => {
      required(marker.name);
      // blank counts as missing
      pattern(marker.name, /\S/);
      maxLength(marker.name, 200);
      SharedFormRules.wholeNumber(marker.hpMax, { min: 1, max: 10_000 });
      SharedFormRules.wholeNumber(marker.armorClass, { min: 0, max: 50 });
    },
    { submission: { action: async () => this.save(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  protected sizeLabel(cells: number): string {
    return this.sizes.find((s) => s.cells === cells)?.label ?? `${cells} cells`;
  }

  protected onPlace(marker: Saved): void {
    const count = this.count();
    if (count === null || this.busy()) return;
    this.place.emit({ markerId: marker.id, count });
    // the spot picked on the map was for these
    this.clearPlaceAt.emit();
  }

  /** dragged onto the map: the canvas hands this back on the drop */
  protected onDragStart(event: DragEvent, marker: Saved): void {
    const data = event.dataTransfer;
    const count = this.count();
    if (!data || count === null) {
      event.preventDefault();
      return;
    }
    const drag: DndVttModels.Vtt.DndTrayDrag = { kind: 'saved', savedMarkerId: marker.id, count };
    data.setData(VTT_DRAG_TYPE, JSON.stringify(drag));
    data.setData(vttDragSizeType(marker.size_cells), '');
    data.effectAllowed = 'copy';
  }

  protected onEdit(marker: Saved): void {
    this.editing.set(marker);
    this.marker.set({
      name: marker.name,
      disposition: marker.disposition,
      sizeCells: marker.size_cells,
      hidden: marker.layer === 'dm',
      hpMax: marker.hp_max,
      armorClass: marker.armor_class,
    });
  }

  protected cancelEdit(): void {
    this.editing.set(null);
    this.marker.set({ ...BLANK });
    this.markerForm().reset();
  }

  /** the count to place, when it's a whole number from 1 to 20 */
  private count(): number | null {
    return this.countForm.count().valid() ? this.placing().count : null;
  }

  private save(): void {
    if (this.busy()) return;
    const v = this.marker();
    const fields: DndVttModels.Vtt.VttSavedMarkerInput = {
      name: v.name.trim(),
      disposition: v.disposition,
      size_cells: v.sizeCells,
      layer: v.hidden ? 'dm' : 'tokens',
      hp_max: v.hpMax,
      armor_class: v.armorClass,
    };
    const editing = this.editing();
    if (editing) this.markerUpdate.emit({ markerId: editing.id, changes: fields });
    else this.markerCreate.emit(fields);
    this.cancelEdit();
  }
}
