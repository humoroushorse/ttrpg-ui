import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, Resource } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { pageMeta } from '@ttrpg-ui/shared/core/util';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndMonsterModels } from '@ttrpg-ui/features/dnd/monsters/models';
import { DndMonsterStatBlockComponent } from '@ttrpg-ui/features/dnd/monsters/ui';

type Monster = DndMonsterModels.Monsters.MonsterSchema;

/** `value()` throws while a resource is in error, so read it through this */
const valueOf = <T>(resource: Resource<T | undefined>): T | undefined =>
  resource.hasValue() ? resource.value() : undefined;

@Component({
  selector: 'lib-page-dnd-monsters-view',
  imports: [
    DndMonsterStatBlockComponent,
    MatButtonModule,
    MatCardModule,
    MatDividerModule,
    MatIconModule,
    MatProgressBarModule,
    RouterLink,
  ],
  templateUrl: './page-dnd-monsters-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndMonstersViewComponent {
  /** Route resource (`monsterRouteResources`) */
  readonly monster = input.required<Resource<Monster | undefined>>();

  /** Keeps the last monster on screen while the next one loads */
  protected readonly shown = linkedSignal<Monster | undefined, Monster | undefined>({
    source: () => valueOf(this.monster()),
    computation: (value, previous) => value ?? previous?.value,
  });

  /** "Monster Manual (2024), p. 142": the year tells the 2014 and 2024 books apart */
  protected readonly sourceLine = computed(() => {
    const monster = this.shown();
    if (!monster) return '';
    const page = monster.stat_block.source_page;
    return [
      `${monster.source.name} (${monster.dnd_version_year})`,
      page && `p. ${page}`,
      monster.is_homebrew && 'Homebrew',
    ]
      .filter(Boolean)
      .join(', ');
  });
  protected readonly errorMessage = computed(() => {
    const error = this.monster().error();
    if (!error) return null;
    return error instanceof HttpErrorResponse && error.status === 404 ? 'Monster not found.' : getErrorMessage(error);
  });

  constructor() {
    pageMeta(() => {
      const monster = this.shown();
      // the 2014 and 2024 printings share a name, so the title says which
      return {
        title: [
          monster ? `${monster.name} (${monster.source.name_short} ${monster.dnd_version_year})` : 'Monster',
          'D&D Monsters',
        ],
        description: monster
          ? `${monster.name}, a D&D monster from ${monster.source.name} (${monster.dnd_version_year}).`
          : 'View a D&D monster.',
      };
    });
  }
}
