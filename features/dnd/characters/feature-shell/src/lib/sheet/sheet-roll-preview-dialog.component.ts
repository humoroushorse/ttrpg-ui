import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';

type Preview = DndCampaignModels.Log.SheetRollPreview;
type Term = DndCampaignModels.Log.LogDiceTerm;

/** "+3", "+1d4", "−1d4": a term as it's added */
function amountOf(term: Pick<Term, 'sign' | 'count' | 'sides' | 'value'>): string {
  const sign = term.sign < 0 ? '−' : '+';
  return term.sides ? `${sign}${term.count}d${term.sides}` : `${sign}${term.value ?? 0}`;
}

/**
 * Show modifiers instead of rolling: what a sheet roll would add, for a table without the app's dice. Nothing is
 * rolled or logged; the server builds it as it would the roll, so it's what the app would add
 */
@Component({
  selector: 'lib-dnd-sheet-roll-preview-dialog',
  imports: [MatButtonModule, MatDialogModule, SharedDialogHeaderComponent],
  templateUrl: './sheet-roll-preview-dialog.component.html',
  styleUrl: './sheet-roll-preview-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetRollPreviewDialogComponent {
  protected readonly preview = inject<Preview>(MAT_DIALOG_DATA);

  /** the d20 first ("d20, with disadvantage"), then each bonus with where it comes from */
  protected readonly lines = this.preview.terms.map((term) => {
    if (term.sides === 20 && term.count === 1 && term.sign > 0) {
      const mode = this.preview.mode === 'normal' ? '' : `, with ${this.preview.mode}`;
      return { amount: 'd20', source: `the roll${mode}` };
    }
    return { amount: amountOf(term), source: term.label ?? (term.sides ? 'dice' : 'bonus') };
  });

  protected readonly optional = (this.preview.optional ?? []).map((bonus) => ({
    key: bonus.key,
    once: !!bonus.once,
    source: bonus.label,
    amount: bonus.die
      ? bonus.die.startsWith('-')
        ? `−${bonus.die.slice(1)}`
        : `+${bonus.die}`
      : `${(bonus.amount ?? 0) < 0 ? '−' : '+'}${Math.abs(bonus.amount ?? 0)}`,
  }));

  /** "d20 + 5 + 1d4": the numbers added up, the dice listed */
  protected readonly total = (() => {
    let flat = 0;
    const dice: string[] = [];
    for (const term of this.preview.terms) {
      if (term.sides) dice.push(`${term.sign < 0 ? '− ' : dice.length ? '+ ' : ''}${term.count}d${term.sides}`);
      else flat += term.sign * (term.value ?? 0);
    }
    const parts = dice.map((d) => d.replace(/^1d20$/, 'd20'));
    if (flat) parts.splice(1, 0, `${flat < 0 ? '−' : '+'} ${Math.abs(flat)}`);
    return parts.join(' ');
  })();
}
