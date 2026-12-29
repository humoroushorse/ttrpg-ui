import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { castLevels, defaultCast, DndSlotsInHand, slotsLeft } from './cast-levels';

type Slot = DndVttModels.Spells.DndSlotKind;

export interface DndCastData {
  spell: DndVttModels.Spells.VttSpellEntrySchema;
  characterName: string;
  hand: DndSlotsInHand;
  /** the table lets the viewer cast without a slot (a DM always) */
  withoutSlot: boolean;
  /** the viewer may draw its area now; else it waits for the DM to place */
  canDraw: boolean;
  /** false: there's no map to put its area on (a character with no campaign); default true */
  withMap?: boolean;
  concentratingOn?: string | null;
}

/** How to cast it: the level, what it spends, and whether its area goes on the map (now, or waiting for the DM) */
export interface DndCastChoice {
  level: number;
  slot: Slot;
  map: 'now' | 'waiting' | 'none';
}

interface CastModel {
  level: number;
  slot: 'slot' | 'pact';
  where: 'map' | 'none';
}

/** Casting a spell of 1st level or higher: its level, its slot, on the map or not; Cast without a slot when none's left */
@Component({
  selector: 'lib-dnd-cast-dialog',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatFormFieldModule,
    MatSelectModule,
    SharedDialogHeaderComponent,
  ],
  templateUrl: './dnd-cast-dialog.component.html',
  styleUrl: './dnd-cast-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCastDialogComponent {
  protected readonly data = inject<DndCastData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<DndCastDialogComponent, DndCastChoice>>(MatDialogRef);
  protected readonly ordinal = DndVttModels.Spells.ordinal;
  protected readonly levels = castLevels(this.data.hand, this.data.spell.level);
  /** the character has slots of both kinds, so it picks */
  protected readonly bothKinds = this.data.hand.pactSlots > 0 && this.data.hand.slots.some((n) => n > 0);
  /** its area may go on the map: Its area's choice shows */
  protected readonly hasArea = this.data.spell.area_shapes.length > 0 && this.data.withMap !== false;
  protected readonly model = signal<CastModel>({
    ...defaultCast(this.data.hand, this.data.spell.level),
    where: 'map',
  } as CastModel);
  protected readonly castForm = form(this.model, {
    submission: { action: async () => (this.noSlot() ? undefined : this.cast(false)) },
  });
  /** what it spends at the level picked: [left, of] */
  protected readonly left = computed(() => {
    const { level, slot } = this.model();
    if (slot === 'pact' && level !== this.data.hand.pactSlotLevel) return [0, 0] as const;
    return slotsLeft(this.data.hand, level, slot);
  });
  protected readonly noSlot = computed(() => this.left()[0] === 0);
  /** "3rd-level slot: 1 of 2 left" */
  protected readonly slotLine = computed(() => {
    const { level, slot } = this.model();
    const [left, of] = this.left();
    const kind = slot === 'pact' ? 'Pact' : `${this.ordinal(level)}-level`;
    if (left > 0) return `${kind} slot: ${left} of ${of} left`;
    return of > 0 ? `No ${kind.toLowerCase()} slot left` : `No ${kind.toLowerCase()} slots at this level`;
  });
  protected readonly lasting = computed(() => {
    const spell = this.data.spell;
    const duration = spell.duration ? `${spell.duration.amount} ${spell.duration.unit}` : '';
    if (spell.concentration) return `Concentration${duration ? `, up to ${duration}` : ''}`;
    if (spell.duration_kind === 'instantaneous') return 'Instantaneous: its area goes when the turn moves on';
    return duration ? `Lasts ${duration}` : '';
  });

  protected readonly endsConcentration = computed(() => {
    const { spell, concentratingOn } = this.data;
    if (!spell.concentration || !concentratingOn || concentratingOn.toLowerCase() === spell.name.toLowerCase())
      return '';
    return `Casting ${spell.name} ends your concentration on ${concentratingOn}`;
  });
  protected cast(withoutSlot: boolean): void {
    const { level, slot, where } = this.model();
    const map = !this.hasArea || where === 'none' ? 'none' : this.data.canDraw ? 'now' : 'waiting';
    this.dialogRef.close({ level, slot: withoutSlot ? 'none' : slot, map });
  }
}
