import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { form, FormField, FormRoot, maxLength, pattern, required } from '@angular/forms/signals';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { countCells } from '@ttrpg-ui/shared/vtt/util';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Area = DndVttModels.Areas.VttAreaSchema;
type Kind = DndVttModels.Areas.DndDrawnAreaKind;

export interface DndVttNewArea {
  kind: Kind;
  name: string;
  /** null: the kind's */
  description: string | null;
  /** a spell area's */
  casterCharacterId?: string;
  spellName?: string;
}

/** a character who can cast: the DMs', the campaign's; a player's, their own */
export interface DndVttCaster {
  id: string;
  name: string;
}

/**
 * DM tools → Areas: the scene's areas by kind, each with its switches (on, shown to players, difficult terrain), and
 * per kind a New button: a name and a description, then the drawing tool.
 */
@Component({
  selector: 'lib-dnd-vtt-areas-panel',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatTooltipModule,
    NgTemplateOutlet,
  ],
  templateUrl: './dnd-vtt-areas-panel.component.html',
  styleUrl: './dnd-vtt-areas-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttAreasPanelComponent {
  readonly areas = input<readonly Area[]>([]);
  /** the groups shown: DM tools all but the arrival zone; a player's tray their spell areas */
  readonly kinds = input<readonly Kind[]>(DndVttModels.Areas.DND_DRAWN_AREA_KINDS);
  /** who a new spell area can be cast by */
  readonly casters = input<readonly DndVttCaster[]>([]);
  /** players: only On and Shown to others; the rest is the DMs' */
  readonly gm = input(true);
  readonly busy = input(false);
  /** a drawing is on: the buttons that start one wait */
  readonly drawing = input(false);
  readonly create = output<DndVttNewArea>();
  readonly areaChange = output<{ areaId: string; fields: DndVttModels.Areas.DndAreaFields }>();
  readonly redraw = output<string>();
  readonly remove = output<string>();

  private readonly confirm = inject(SharedConfirmService);

  protected readonly groups = computed(() =>
    this.kinds().map((kind) => ({ kind, ...DndVttModels.Areas.AREA_KINDS[kind] })),
  );

  protected readonly byKind = computed(() => {
    const groups = new Map<string, Area[]>();
    for (const area of this.areas()) groups.set(area.kind, [...(groups.get(area.kind) ?? []), area]);
    return groups;
  });

  /** the kind whose New form is open */
  protected readonly adding = signal<Kind | null>(null);
  /** the area whose name and description are being changed */
  protected readonly editing = signal<string | null>(null);

  protected readonly draft = signal({ name: '', description: '', caster: '', spell: '' });
  /** a new spell area: its name is its spell and caster's */
  protected readonly addingSpell = computed(() => this.adding() === 'spell');
  protected readonly areaForm = form(
    this.draft,
    (fields) => {
      required(fields.name, { when: () => !this.addingSpell() });
      // blank counts as missing
      pattern(fields.name, /\S/);
      maxLength(fields.name, 200);
      maxLength(fields.description, 1000);
      required(fields.caster, { when: () => this.addingSpell() });
      required(fields.spell, { when: () => this.addingSpell() });
      pattern(fields.spell, /\S/);
      maxLength(fields.spell, 200);
    },
    { submission: { action: async () => this.save(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  protected cellCount(area: Area): string {
    const count = countCells(area.cells);
    return count === 1 ? '1 cell' : `${count} cells`;
  }

  protected descriptionOf(area: Area): string | null {
    return DndVttModels.Areas.areaDescription(area);
  }

  protected onNew(kind: Kind): void {
    this.editing.set(null);
    const caster = this.casters().length === 1 ? this.casters()[0].id : '';
    this.draft.set({ name: DndVttModels.Areas.AREA_KINDS[kind].label, description: '', caster, spell: '' });
    this.areaForm().reset();
    this.adding.set(kind);
  }

  protected onEdit(area: Area): void {
    this.adding.set(null);
    this.draft.set({ name: area.name, description: area.description ?? '', caster: '', spell: '' });
    this.areaForm().reset();
    this.editing.set(area.id);
  }

  protected onCancel(): void {
    this.adding.set(null);
    this.editing.set(null);
  }

  protected onRemove(area: Area): void {
    this.confirm
      .ask({
        title: `Delete ${area.name}?`,
        message: 'Its cells are no longer marked, for anyone.',
        confirm: 'Delete',
        danger: true,
      })
      .subscribe((yes) => yes && this.remove.emit(area.id));
  }

  private save(): void {
    const draft = this.draft();
    const description = draft.description.trim() || null;
    const kind = this.adding();
    const areaId = this.editing();
    if (kind === 'spell') {
      const spellName = draft.spell.trim();
      const caster = this.casters().find((c) => c.id === draft.caster);
      const name = `${spellName} (${caster?.name ?? 'a caster'})`;
      this.create.emit({ kind, name, description, casterCharacterId: draft.caster, spellName });
      this.onCancel();
      return;
    }
    const name = draft.name.trim();
    if (kind) this.create.emit({ kind, name, description });
    else if (areaId) this.areaChange.emit({ areaId, fields: { name, description } });
    this.onCancel();
  }
}
