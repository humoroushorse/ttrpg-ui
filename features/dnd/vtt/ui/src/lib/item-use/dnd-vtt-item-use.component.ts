import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { disabled, form, FormField, FormRoot, required, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
type Item = DndVttModels.Spells.VttActionItemSchema;
type Option = DndVttModels.Items.VttItemOptionSchema;
/** What was picked: charges spent on its own, a spell cast from it, or its waiting recharge rolled */
export type DndItemUse =
  | { kind: 'spend'; charges: number }
  | { kind: 'cast'; option: Option; charges: number; level: number }
  | { kind: 'recharge' };
interface ItemUseData {
  name: string;
  item: Item;
}
/** the other use: charges with no spell named */
const OTHER = -1;
/** The charges an option may take: its own, or a range for a higher level ("up to 3", "1 or more") */
const rangeOf = (option: Option | undefined, left: number) => {
  if (!option) return { min: 1, max: left };
  if (option.up_to === undefined) return { min: option.charges, max: option.charges };
  return { min: option.charges, max: option.up_to === 0 ? left : Math.min(option.up_to, left) };
};
/**
 * An item with charges, used at the table: one of the spells it casts (its cost from its text, more for a higher
 * level where it allows), or any number of charges for another use; and its recharge, when the clock left it to the
 * players' roll.
 */
@Component({
  selector: 'lib-dnd-vtt-item-use',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatRadioModule,
    SharedDialogHeaderComponent,
  ],
  templateUrl: './dnd-vtt-item-use.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttItemUseComponent {
  protected readonly data = inject<ItemUseData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<DndVttItemUseComponent, DndItemUse>);
  protected readonly other = OTHER;
  protected readonly item = this.data.item;
  protected readonly max = this.item.charges_max ?? 0;
  protected readonly left = Math.max(this.max - this.item.charges_used, 0);
  protected readonly options = (this.item.options ?? []).filter((option) => option.charges <= this.left);
  protected readonly rechargeLine = this.item.recharge ? DndVttModels.Items.rechargeLine(this.item.recharge) : '';
  protected readonly model = signal({
    choice: this.options.length ? 0 : OTHER,
    charges: (this.options[0]?.charges ?? 1) as number | null,
  });
  private readonly option = computed(() => this.options[this.model().choice]);
  protected readonly range = computed(() => rangeOf(this.option(), this.left));
  protected readonly useForm = form(
    this.model,
    (fields) => {
      required(fields.charges);
      SharedFormRules.wholeNumber(fields.charges, { min: 1, max: Math.max(this.left, 1) });
      validate(fields.charges, ({ value }) => {
        const charges = value();
        const { min, max } = this.range();
        return charges !== null && (charges < min || charges > max) ? { kind: 'range' } : undefined;
      });
      disabled(fields.charges, () => this.range().min === this.range().max);
    },
    { submission: { action: async () => this.use(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );
  /** "Cast Web", "Use 2 charges" */
  protected readonly useLabel = computed(() => {
    const option = this.option();
    if (option) return `Cast ${option.name}`;
    const charges = this.model().charges ?? 1;
    return `Use ${charges} charge${charges === 1 ? '' : 's'}`;
  });
  constructor() {
    // a spell picked takes its own cost to begin with
    effect(() => {
      const choice = this.useForm.choice().value();
      untracked(() => {
        const option = this.options[choice];
        this.model.update((m) => ({ ...m, charges: option ? option.charges : (m.charges ?? 1) }));
      });
    });
  }
  protected chargesLabel(option: Option): string {
    const cost = option.up_to === undefined ? `${option.charges}` : `${option.charges} or more`;
    return `${option.name} · ${cost} charge${option.charges === 1 && option.up_to === undefined ? '' : 's'}`;
  }
  protected recharge(): void {
    this.dialogRef.close({ kind: 'recharge' });
  }
  private use(): void {
    const charges = this.model().charges ?? 1;
    const option = this.option();
    if (!option) {
      this.dialogRef.close({ kind: 'spend', charges });
      return;
    }
    // a higher level for each charge past its own (a Wand of Fireballs), unless the item names the level
    const level = option.level ?? option.spell_level + (charges - option.charges);
    this.dialogRef.close({ kind: 'cast', option, charges, level: Math.min(level, 9) });
  }
}
@Injectable({ providedIn: 'root' })
export class DndVttItemUseService {
  private readonly dialog = inject(MatDialog);
  open(name: string, item: Item): MatDialogRef<DndVttItemUseComponent, DndItemUse> {
    return this.dialog.open<DndVttItemUseComponent, ItemUseData, DndItemUse>(DndVttItemUseComponent, {
      data: { name, item },
      width: '28rem',
      maxWidth: '95vw',
    });
  }
}
