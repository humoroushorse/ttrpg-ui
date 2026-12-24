import { TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, input, OnInit, output, signal, untracked } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { DndCatalogLinkComponent } from '@ttrpg-ui/features/dnd/catalog/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Spell = DndVttModels.Casts.DndCastSpell;

interface SpellSearch {
  list: DndVttModels.Casts.DndSpellList;
  name: string;
  shapes: DndVttModels.Casts.DndSpellAreaShape[];
  level: number | null;
}

const LEVELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** "Cantrip", "3rd level" */
export function spellLevelLabel(level: number): string {
  if (level === 0) return 'Cantrip';
  const suffix = level === 1 ? 'st' : level === 2 ? 'nd' : level === 3 ? 'rd' : 'th';
  return `${level}${suffix} level`;
}

/**
 * The Spells tab: the spells of the campaign's edition with an area (by name, shape and level), or that summon. Cast
 * puts its area on the cursor (the page's cast bar takes it from there), cast from the token selected; Summon opens
 * what it summons.
 */
@Component({
  selector: 'lib-dnd-vtt-spell-picker',
  imports: [
    FormField,
    DndCatalogLinkComponent,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    TitleCasePipe,
  ],
  templateUrl: './dnd-vtt-spell-picker.component.html',
  styleUrl: './dnd-vtt-spell-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttSpellPickerComponent implements OnInit {
  readonly spells = input<readonly Spell[]>([]);
  readonly total = input(0);
  readonly loading = input(false);
  readonly edition = input<DndVttModels.Monster.DndEdition | null>(null);
  /** the token a cast starts from; null: no caster */
  readonly casterName = input<string | null>(null);
  /** a player's casts start only from tokens they play */
  readonly ownTokens = input(false);
  /** the search when it was last open: closing DM tools (a Cast closes it) and opening it again keeps it */
  readonly lastSearch = input<DndVttModels.Casts.DndCastQuery | null>(null);
  readonly queryChange = output<DndVttModels.Casts.DndCastQuery>();
  readonly cast = output<Spell>();
  readonly summon = output<Spell>();
  protected readonly shapes = DndVttModels.Casts.DND_SPELL_AREA_SHAPES;
  protected readonly levels = LEVELS;
  protected readonly levelLabel = spellLevelLabel;
  private readonly search = signal<SpellSearch>({ list: 'areas', name: '', shapes: [], level: null });
  protected readonly searchForm = form(this.search);

  constructor() {
    effect(() => {
      const list = this.searchForm.list().value();
      const name = this.searchForm.name().value();
      const shapes = this.searchForm.shapes().value();
      const level = this.searchForm.level().value();
      untracked(() => this.queryChange.emit({ list, name, shapes, level }));
    });
  }

  ngOnInit(): void {
    const last = this.lastSearch();
    if (last) this.search.set({ ...last, shapes: [...last.shapes] });
  }
  /** "Cantrip · sphere · 150 ft" */
  protected meta(spell: Spell): string {
    const range = spell.range_feet ? `${spell.range_feet} ft` : spell.range_kind === 'self' ? 'self' : '';
    const shapes = this.search().list === 'areas' ? (spell.area_shapes ?? []).join(', ') : '';
    return [spellLevelLabel(spell.level), shapes, range].filter(Boolean).join(' · ');
  }
}
