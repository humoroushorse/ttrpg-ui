import { ChangeDetectionStrategy, Component, effect, input, output, signal, untracked } from '@angular/core';
import { form, FormField, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedFormRules } from '@ttrpg-ui/shared/forms/util';
import { Cell, VTT_DRAG_TYPE, vttDragSizeType } from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Summary = DndVttModels.Monster.DndMonsterSummary;

interface MonsterSearch {
  name: string;
  challengeRating: string | null;
  creatureType: string | null;
  count: number | null;
  hitPoints: DndVttModels.Monster.DndMonsterHitPoints;
  hidden: boolean;
}

/**
 * DM tools' Monsters tab: the SRD monsters of the campaign's edition, by name, challenge rating and
 * type. Place puts count of one on the map (at the spot picked, else the nearest free one to the
 * middle); dragging a row puts them where it's dropped.
 */
@Component({
  selector: 'lib-dnd-vtt-monster-picker',
  imports: [
    FormField,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatTooltipModule,
  ],
  templateUrl: './dnd-vtt-monster-picker.component.html',
  styleUrl: './dnd-vtt-monster-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttMonsterPickerComponent {
  readonly monsters = input<readonly Summary[]>([]);
  readonly total = input(0);
  readonly loading = input(false);
  readonly edition = input<DndVttModels.Monster.DndEdition | null>(null);
  /** false while the temporary "SRD only" is off: every monster is listed */
  readonly srdOnly = input(true);
  readonly busy = input(false);
  /** a spot picked on the map (right-click "Place a monster here"): the next ones go there */
  readonly placeAt = input<Cell | null>(null);

  readonly queryChange = output<DndVttModels.Monster.DndMonsterQuery>();
  readonly place = output<DndVttModels.Monster.DndMonsterPlace>();
  readonly statBlockOpen = output<string>();
  readonly clearPlaceAt = output<void>();
  /** one as a character's summon, from the summon panel */
  readonly summonCreature = output<void>();

  protected readonly challengeRatings = DndVttModels.Monster.DND_CHALLENGE_RATINGS;
  protected readonly creatureTypes = DndVttModels.Monster.DND_CREATURE_TYPES;

  private readonly search = signal<MonsterSearch>({
    name: '',
    challengeRating: null,
    creatureType: null,
    count: 1,
    hitPoints: 'average',
    hidden: false,
  });
  protected readonly searchForm = form(this.search, (search) => {
    required(search.count);
    SharedFormRules.wholeNumber(search.count, { min: 1, max: 20 });
  });

  constructor() {
    effect(() => {
      const name = this.searchForm.name().value();
      const challengeRating = this.searchForm.challengeRating().value();
      const creatureType = this.searchForm.creatureType().value();
      untracked(() => this.queryChange.emit({ name, challengeRating, creatureType }));
    });
  }

  protected sizeCells(monster: Summary): number {
    return DndVttModels.Monster.monsterSizeCells(monster.size);
  }

  protected onPlace(monster: Summary): void {
    const placing = this.placing(monster);
    if (!placing || this.busy()) return;
    this.place.emit({ ...placing, at: this.placeAt() });
    // the spot picked on the map was for these
    this.clearPlaceAt.emit();
  }

  /** dragged onto the map: the canvas hands this back on the drop */
  protected onDragStart(event: DragEvent, monster: Summary): void {
    const data = event.dataTransfer;
    const placing = this.placing(monster);
    if (!data || !placing) {
      event.preventDefault();
      return;
    }
    const drag: DndVttModels.Vtt.DndTrayDrag = { kind: 'monster', ...placing };
    data.setData(VTT_DRAG_TYPE, JSON.stringify(drag));
    data.setData(vttDragSizeType(placing.sizeCells), '');
    data.effectAllowed = 'copy';
  }

  /** null while the count is wrong; its error shows */
  private placing(monster: Summary): Omit<DndVttModels.Monster.DndMonsterPlace, 'at'> | null {
    const count = this.searchForm.count();
    count.markAsTouched();
    const { count: value, hitPoints, hidden } = this.search();
    if (!count.valid() || value === null) return null;
    return { monsterId: monster.id, count: value, hitPoints, hidden, sizeCells: this.sizeCells(monster) };
  }
}
