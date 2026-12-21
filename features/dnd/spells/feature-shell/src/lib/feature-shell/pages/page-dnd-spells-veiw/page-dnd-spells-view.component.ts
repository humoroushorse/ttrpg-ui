import { ChangeDetectionStrategy, Component, computed, effect, inject, input, Resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Meta, Title } from '@angular/platform-browser';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDividerModule } from '@angular/material/divider';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { SharedCoreService } from '@ttrpg-ui/shared/core/data-access';
import { DndCatalogModels } from '@ttrpg-ui/features/dnd/catalog/models';
import { catalogPage } from '@ttrpg-ui/features/dnd/catalog/data-access';
import {
  DndCatalogHtmlComponent,
  DndCatalogNotFoundComponent,
  DndCatalogVersionsComponent,
} from '@ttrpg-ui/features/dnd/catalog/ui';
import { DndSpellModels } from '@ttrpg-ui/features/dnd/spells/models';

type Spell = DndSpellModels.Spells.SpellSchema;

type Stat = { label: string; value: string };

/** Search results cut descriptions off around here */
const META_DESCRIPTION_LENGTH = 155;

const words = (value: string): string => value.replaceAll('_', ' ');

const capitalize = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);

const count = (amount: number | null, unit: string): string =>
  amount === null ? words(unit) : `${amount} ${words(unit)}${amount === 1 ? '' : 's'}`;

const yesNo = (value: boolean | null): string => (value === null ? '?' : value ? 'Yes' : 'No');

const { levelSchool, bodyHtml, components } = DndSpellModels.SpellText;
/** "Player's Handbook (2024), p. 241": the year tells the 2014 and 2024 books apart */
const sourceLine = (spell: Spell): string =>
  [
    `${spell.source.name} (${spell.dnd_version_year})`,
    spell.source_page && `p. ${spell.source_page}`,
    spell.is_homebrew && 'Homebrew',
  ]
    .filter(Boolean)
    .join(', ');

/** Book order, then D&D Beyond's attack/save and damage when the spell has them */
const castingStats = (spell: Spell): Stat[] =>
  [
    { label: 'Casting Time', value: spell.casting_time },
    { label: 'Range', value: spell.range },
    { label: 'Components', value: components(spell) },
    { label: 'Duration', value: spell.duration },
    {
      label: 'Attack/Save',
      value: [
        spell.has_attack_roll && 'Attack Roll',
        spell.difficulty_class_type && `${spell.difficulty_class_type.toUpperCase()} Save`,
      ]
        .filter(Boolean)
        .join(', '),
    },
    { label: 'Damage', value: spell.damage_type ? capitalize(spell.damage_type) : '' },
  ].filter((stat) => stat.value);

/** The columns the database generates from `vtt`, i.e. what the VTT read from the spell text */
const vttStats = (spell: Spell): Stat[] => [
  {
    label: 'Activation',
    value: spell.activation_cost ? count(spell.activation_amount, spell.activation_cost) : '?',
  },
  {
    label: 'Range',
    value: spell.range_kind === 'distance' ? `${spell.range_feet} ft` : words(spell.range_kind ?? '?'),
  },
  {
    label: 'Duration',
    value:
      spell.duration_kind === 'timed' && spell.duration_unit
        ? count(spell.duration_amount, spell.duration_unit)
        : words(spell.duration_kind ?? '?'),
  },
  { label: 'Sustain', value: spell.sustain ? capitalize(words(spell.sustain)) : 'None' },
  { label: 'Attack Roll', value: yesNo(spell.has_attack_roll) },
  { label: 'Save', value: yesNo(spell.has_save) },
  { label: 'Summons', value: yesNo(spell.has_summon) },
];

/** The description as plain text, cut at a word for the meta description */
const metaDescription = (spell: Spell): string => {
  const text = spell.description
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= META_DESCRIPTION_LENGTH) return text;
  return `${text.slice(0, text.lastIndexOf(' ', META_DESCRIPTION_LENGTH))}…`;
};

@Component({
  selector: 'lib-page-dnd-spells-view',
  imports: [
    DndCatalogHtmlComponent,
    DndCatalogNotFoundComponent,
    DndCatalogVersionsComponent,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatDividerModule,
    MatExpansionModule,
    MatIconModule,
    MatProgressBarModule,
  ],
  templateUrl: './page-dnd-spells-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './page-dnd-spells-view.component.scss',
})
export class PageDndSpellsViewComponent {
  private readonly meta = inject(Meta);

  private readonly title = inject(Title);

  private readonly appTitle = inject(SharedCoreService).appTitle;

  /** Route resource (`spellRouteResources`): the spell to show and its versions */
  readonly lookup = input.required<Resource<DndCatalogModels.Catalog.CatalogLookup<Spell> | undefined>>();
  /** Route resource: what the URL might have meant, after a 404 */
  readonly suggestions = input.required<Resource<DndCatalogModels.Catalog.CatalogVersion[] | undefined>>();

  protected readonly page = catalogPage(this.lookup, this.suggestions);

  protected readonly view = computed(() => {
    const spell = this.page.shown();
    if (!spell) return undefined;
    return {
      spell,
      sourceLine: sourceLine(spell),
      levelSchool: levelSchool(spell),
      castingStats: castingStats(spell),
      bodyHtml: bodyHtml(spell),
      vttStats: vttStats(spell),
    };
  });

  constructor() {
    // the document head lives outside Angular's templates, so it needs an effect
    effect(() => {
      const spell = this.page.shown();
      const name = spell ? `${spell.name} (${spell.source.name_short} ${spell.dnd_version_year})` : 'Spell';
      this.title.setTitle(`${name} | D&D Spells | ${this.appTitle}`);
      this.meta.updateTag({ name: 'description', content: spell ? metaDescription(spell) : 'View a D&D spell.' });
    });
  }
}
