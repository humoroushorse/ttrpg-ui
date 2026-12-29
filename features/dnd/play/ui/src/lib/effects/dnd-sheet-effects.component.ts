import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { exhaustionLines, MAX_EXHAUSTION } from './exhaustion';

type Effect = DndVttModels.Vtt.VttEffectSchema;

/** one effect as the card lists it */
interface EffectRow {
  effect: Effect;
  icon: string;
  /** "Bad · from Kira · 1 minutes · concentration" */
  line: string;
}

const POLARITY_WORDS: Record<DndVttModels.Vtt.DndPolarity, string> = { good: 'Good', bad: 'Bad', neutral: 'Neutral' };

const POLARITY_ICONS: Record<DndVttModels.Vtt.DndPolarity, string> = {
  good: 'add_circle',
  bad: 'remove_circle',
  neutral: 'circle',
};

/**
 * A character's conditions and effects on its sheet: each with whether it's good or bad, who it's from and how long
 * it lasts, key ones first; Add and Remove for whoever may change them. Then its exhaustion, a stepper from 0 to 6,
 * with what the level does in the character's edition. The state comes in; the page sends the changes.
 */
@Component({
  selector: 'lib-dnd-sheet-effects',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './dnd-sheet-effects.component.html',
  styleUrl: './dnd-sheet-effects.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetEffectsComponent {
  readonly effects = input.required<readonly Effect[]>();
  readonly exhaustion = input(0);
  readonly edition = input<2014 | 2024>(2024);
  /** the character, to name it as an effect's source */
  readonly characterId = input.required<string>();
  readonly characterName = input.required<string>();
  readonly canEdit = input(false);
  readonly busy = input(false);
  /** open the add-status dialog */
  readonly add = output<void>();
  readonly remove = output<Effect>();
  readonly exhaustionChange = output<number>();

  protected readonly maxExhaustion = MAX_EXHAUSTION;
  protected readonly rows = computed<EffectRow[]>(() =>
    [...this.effects()]
      .sort((a, b) => Number(!!b.key) - Number(!!a.key))
      .map((effect) => ({ effect, icon: this.iconOf(effect), line: this.lineOf(effect) })),
  );
  protected readonly exhaustionLines = computed(() => exhaustionLines(this.exhaustion(), this.edition()));

  protected setExhaustion(level: number): void {
    if (level < 0 || level > MAX_EXHAUSTION || this.busy()) return;
    this.exhaustionChange.emit(level);
  }

  private iconOf(effect: Effect): string {
    return effect.condition ? DndVttModels.Vtt.DND_CONDITION_ICONS[effect.condition] : POLARITY_ICONS[effect.polarity];
  }

  private lineOf(effect: Effect): string {
    const parts = [POLARITY_WORDS[effect.polarity]];
    const source = effect.source_character_id;
    if (source) parts.push(source === this.characterId() ? `from ${this.characterName()}` : 'from another character');
    parts.push(effect.duration ? `${effect.duration.amount} ${effect.duration.unit}` : 'until removed');
    if (effect.concentration) parts.push('concentration');
    if (effect.visibility === 'owner') parts.push('only its player and the DM see it');
    if (effect.visibility === 'dms') parts.push('only the DMs see it');
    return parts.join(' · ');
  }
}
