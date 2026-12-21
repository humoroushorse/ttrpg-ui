import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { SharedModels } from '@ttrpg-ui/shared/models';
import { DndCatalogHtmlComponent } from '../catalog-html/dnd-catalog-html.component';

/** One entry of a reading page: its name (linking to its own page), a line under it, its text, a table by level */
export interface DndReadingEntry {
  id: string;
  name: string;
  link: SharedModels.Route.Link;
  /** "Action · 2024", "Condition · 2014" */
  tag?: string;
  html: string;
  levels?: { level: number; effect: string }[];
}

/**
 * A reading page's entries in full, in the order given; with `letters`, grouped under each first letter with a row
 * that jumps to one (its heading takes focus, so the keyboard and screen readers land there too)
 */
@Component({
  selector: 'lib-dnd-reading-list',
  imports: [DndCatalogHtmlComponent, MatButtonModule, RouterLink],
  templateUrl: './dnd-reading-list.component.html',
  styleUrl: './dnd-reading-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndReadingListComponent {
  readonly entries = input.required<DndReadingEntry[]>();
  readonly letters = input(false);
  /** the table's headers: Level and Effect, or AC and Substance */
  readonly levelLabel = input('Level');
  readonly effectLabel = input('Effect');

  private readonly document = inject(DOCUMENT);
  protected readonly groups = computed(() => {
    if (!this.letters()) return [{ letter: '', entries: this.entries() }];
    const byLetter = new Map<string, DndReadingEntry[]>();
    for (const entry of this.entries()) {
      const letter = entry.name.charAt(0).toUpperCase();
      byLetter.set(letter, [...(byLetter.get(letter) ?? []), entry]);
    }
    return [...byLetter].map(([letter, entries]) => ({ letter, entries }));
  });

  protected jump(letter: string): void {
    const heading = this.document.getElementById(`reading-letter-${letter}`);
    heading?.scrollIntoView({ block: 'start' });
    heading?.focus();
  }
}
