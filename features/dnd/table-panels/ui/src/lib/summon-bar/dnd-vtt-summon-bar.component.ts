import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { form, FormField, FormRoot, maxLength, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { Cell, VTT_DRAG_TYPE, vttDragSizeType } from '@ttrpg-ui/shared/vtt/models';
import { DndCatalogLinkComponent } from '@ttrpg-ui/features/dnd/catalog/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Creature = DndVttModels.Summons.DndSummonCreature;

const STEPS: Readonly<Record<string, Cell>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

/** A creature the panel offers, and the tokens of it placed so far ("Wolf 1", "Wolf 2") */
export interface DndVttSummonRow {
  creature: Creature;
  placed: readonly string[];
}

/** What the summon panel shows */
export interface DndVttSummonView {
  /** "Summon Beast"; "Summon a creature" with no spell */
  title: string;
  spell: { name: string; slug: string; source: string } | null;
  options: readonly { index: number; label: string }[];
  option: number;
  controlNote: string | null;
  rows: readonly DndVttSummonRow[];
  currentId: string | null;
  /** "Next: 3 of 8"; null with no spell (one at a time, as many as wanted) */
  progress: { next: number; count: number; upTo: boolean } | null;
  controllers: readonly { id: string; name: string }[];
  controllerId: string | null;
  /** DMs may summon for nobody */
  gm: boolean;
  /** the ghost: what it is, where, and why it isn't allowed, if it isn't */
  label: string;
  warning: boolean;
  /** a search over the list: with no spell (the whole catalog), or a long list */
  searchable: boolean;
}

/**
 * While summoning: the spell (linked), its option, who controls them, the creatures allowed with how many of each are
 * placed, "Next: 3 of 8", and Done. A click on the map puts the current creature down and it stays current; a
 * creature's row can be dragged onto the map instead (one of it); the cell cursor places with Enter. With no spell,
 * a search over the catalog, and a custom name for a plain marker.
 */
@Component({
  selector: 'lib-dnd-vtt-summon-bar',
  imports: [
    DndCatalogLinkComponent,
    FormField,
    FormRoot,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
  ],
  templateUrl: './dnd-vtt-summon-bar.component.html',
  styleUrl: './dnd-vtt-summon-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttSummonBarComponent {
  readonly summon = input.required<DndVttSummonView>();
  /** "row 4, column 7" */
  readonly cursorLabel = input('');
  readonly busy = input(false);
  readonly optionChange = output<number>();
  readonly pick = output<string>();
  readonly controllerChange = output<string | null>();
  readonly searchChange = output<string>();
  readonly cursorMove = output<Cell>();
  readonly cursorPlace = output<void>();
  /** a plain marker with only a name, as the tray's summons were */
  readonly placeCustom = output<{ name: string; sizeCells: number }>();
  readonly done = output<void>();
  private readonly keys = viewChild.required<ElementRef<HTMLElement>>('keys');
  protected readonly sizes = DndVttModels.Vtt.DND_TOKEN_SIZES;
  private readonly custom = signal({ name: '', sizeCells: 1 });
  protected readonly customForm = form(
    this.custom,
    (custom) => {
      required(custom.name);
      maxLength(custom.name, 200);
    },
    { submission: { action: async () => this.onCustom(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  private readonly search = signal({ name: '' });
  protected readonly searchForm = form(this.search);

  constructor() {
    afterNextRender(() => this.keys().nativeElement.focus());
    effect(() => {
      const name = this.searchForm.name().value();
      untracked(() => this.searchChange.emit(name));
    });
  }

  protected sizeLabel(creature: Creature): string {
    return creature.size.join(' or ');
  }

  /** dragged onto the map: the canvas hands this back on the drop */
  protected onDragStart(event: DragEvent, creature: Creature): void {
    const data = event.dataTransfer;
    if (!data) return;
    const drag: DndVttModels.Vtt.DndTrayDrag = { kind: 'summon', monsterId: creature.id };
    data.setData(VTT_DRAG_TYPE, JSON.stringify(drag));
    data.setData(vttDragSizeType(DndVttModels.Monster.monsterSizeCells(creature.size)), '');
    data.effectAllowed = 'copy';
  }

  protected onKey(event: KeyboardEvent): void {
    const step = STEPS[event.key];
    if (step) this.cursorMove.emit(step);
    else if (event.key === ' ' || event.key === 'Enter') this.cursorPlace.emit();
    else if (event.key === 'Escape') this.done.emit();
    else return;
    event.preventDefault();
    // Space would also start panning, and Esc clear the selection
    event.stopPropagation();
  }

  private onCustom(): void {
    const { name, sizeCells } = this.custom();
    if (!name.trim() || this.busy()) return;
    this.placeCustom.emit({ name: name.trim(), sizeCells });
    // the size stays for the next one
    this.custom.set({ name: '', sizeCells });
    this.customForm().reset();
  }
}
