import { booleanAttribute, ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

/**
 * An effect's square, like its tile on the token: a thin border, its polarity's color, a condition's symbol
 * or a spell's two letters. `decorative` when its name is written next to it.
 */
@Component({
  selector: 'lib-dnd-vtt-swatch',
  imports: [MatIconModule],
  template: `
    @if (icon(); as glyph) {
      <mat-icon>{{ glyph }}</mat-icon>
    } @else {
      <span class="g-text-label-sm">{{ label() }}</span>
    }
  `,
  styleUrl: './dnd-vtt-swatch.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': "'dnd-vtt-polarity-' + effect().polarity",
    '[attr.role]': "decorative() ? null : 'img'",
    '[attr.aria-label]': 'decorative() ? null : (name() ?? effect().name)',
    '[attr.aria-hidden]': 'decorative() || null',
  },
})
export class DndVttSwatchComponent {
  readonly effect = input.required<DndVttModels.Vtt.VttEffectSchema>();
  readonly decorative = input(false, { transform: booleanAttribute });
  /** what a screen reader calls it, when not the effect's own name: "Poisoned (2 sources)" */
  readonly name = input<string | null>(null);

  protected readonly icon = computed(() => {
    const code = this.effect().condition;
    return code ? DndVttModels.Vtt.DND_CONDITION_ICONS[code] : null;
  });
  protected readonly label = computed(() => DndVttModels.Vtt.effectLabel(this.effect().name));
}
