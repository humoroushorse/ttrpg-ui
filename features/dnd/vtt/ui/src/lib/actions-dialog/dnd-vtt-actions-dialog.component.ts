import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import {
  actionMeta,
  DndNextRollComponent,
  DndSpellSource,
  DndTurnEntry,
  spellMeta,
  turnSections,
  usesLabel,
} from '@ttrpg-ui/features/dnd/play/ui';

export interface DndVttActionsData {
  characterName: string;
  uses: DndVttModels.Spells.DndTurnUse;
  gm: boolean;
  lists: Signal<DndVttModels.Spells.VttCharacterActionsSchema | null>;
  loading: Signal<boolean>;
  /** DMs' Every spell: the edition's, by name */
  everySpells: Signal<readonly DndVttModels.Spells.VttSpellEntrySchema[]>;
  searchEvery: (name: string) => void;
  /** null for a marker: stars are a character's */
  star: ((key: string, favorite: boolean) => void) | null;
  /** a marker has no spells to pick from */
  spells: boolean;
  /** a character's attack rolls, to the log (they don't take the action); null for a marker */
  roll: ((request: { kind: 'attack' | 'damage'; attack: string }, attackName: string) => void) | null;
  /** the next attack roll's d20 */
  nextRoll: WritableSignal<DndVttModels.Vtt.DndRollMode>;
}

/** What was picked: the dialog closes with it, and the caller takes the action or opens the cast */
export type DndVttActionPick = DndTurnEntry;

/**
 * What a character can do with its action, bonus action or reaction: Favorites and Recently used first, then the
 * standard actions and its spells (Your spells, All you can cast, and for DMs Every spell). A star on each.
 */
@Component({
  selector: 'lib-dnd-vtt-actions-dialog',
  imports: [
    DndNextRollComponent,
    FormField,
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    SharedDialogHeaderComponent,
  ],
  templateUrl: './dnd-vtt-actions-dialog.component.html',
  styleUrl: './dnd-vtt-actions-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttActionsDialogComponent {
  protected readonly data = inject<DndVttActionsData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<DndVttActionsDialogComponent, DndVttActionPick>>(MatDialogRef);
  protected readonly title = `${this.data.characterName}: ${usesLabel(this.data.uses)}`;
  protected readonly filter = signal<{ source: DndSpellSource; name: string }>({ source: 'yours', name: '' });
  protected readonly filterForm = form(this.filter);
  protected readonly sections = computed(() =>
    turnSections(this.data.lists(), this.data.uses, this.filterForm.source().value(), this.data.everySpells()),
  );
  protected readonly meta = spellMeta;
  /** Next roll shows while there are attacks to roll */
  protected readonly hasAttacks = computed(
    () => !!this.data.roll && this.sections().some((s) => s.entries.some((e) => this.isAttack(e))),
  );

  protected isAttack(item: DndTurnEntry): boolean {
    return item.kind === 'action' && item.entry.kind === 'attack';
  }

  protected roll(kind: 'attack' | 'damage', item: DndTurnEntry): void {
    if (item.kind === 'action' && item.entry.attack)
      this.data.roll?.({ kind, attack: item.entry.attack }, item.entry.name);
  }

  constructor() {
    // Every spell searches the catalog by name
    effect(() => {
      const { source, name } = this.filter();
      if (source === 'every') this.data.searchEvery(name);
    });
  }

  /** an action entry's line, with what's left of its limited use */
  protected actionLine(item: DndTurnEntry): string {
    if (item.kind !== 'action') return '';
    const key = item.entry.limited_key;
    const limited = key ? this.data.lists()?.limited_uses.find((u) => u.key === key) : undefined;
    return actionMeta(item.entry, limited);
  }

  protected pick(entry: DndTurnEntry): void {
    this.dialogRef.close(entry);
  }

  protected toggleStar(entry: DndTurnEntry): void {
    this.data.star?.(entry.entry.key, !entry.entry.favorite);
  }
}
