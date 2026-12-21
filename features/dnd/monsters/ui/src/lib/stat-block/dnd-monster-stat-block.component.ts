import { TitleCasePipe, UpperCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DndMonsterModels } from '@ttrpg-ui/features/dnd/monsters/models';
import { DndCatalogHtmlComponent } from '@ttrpg-ui/features/dnd/catalog/ui';
import { abilityRows, defenseLines, detailLines, kindLine, statSections } from './stat-block';

/**
 * A monster's stat block, under its name (the page or panel shows the name). Laid out from the catalog's
 * fields; only each trait's and action's text is the catalog's HTML.
 */
@Component({
  selector: 'lib-dnd-monster-stat-block',
  imports: [DndCatalogHtmlComponent, TitleCasePipe, UpperCasePipe],
  templateUrl: './dnd-monster-stat-block.component.html',
  styleUrl: './dnd-monster-stat-block.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndMonsterStatBlockComponent {
  readonly monster = input.required<DndMonsterModels.Monsters.MonsterSchema>();
  /** the level of the section headings (Actions, Reactions): one below the name's */
  readonly sectionLevel = input<2 | 3 | 4>(2);

  protected readonly kind = computed(() => kindLine(this.monster()));
  protected readonly defense = computed(() => defenseLines(this.monster()));
  protected readonly abilities = computed(() => abilityRows(this.monster().stat_block));
  protected readonly details = computed(() => detailLines(this.monster()));
  protected readonly sections = computed(() => statSections(this.monster().stat_block));
}
