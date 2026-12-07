import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { TextFieldModule } from '@angular/cdk/text-field';
import { form, FormField, FormRoot, pattern, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndCharacterApiService } from '@ttrpg-ui/features/dnd/characters/data-access';

type Character = DndCharacterModels.Characters.CharacterDetail;
type Details = DndCharacterModels.Characters.CharacterDetails;
type TextKey = Exclude<keyof Details, 'portrait'>;
type Text = Record<TextKey, string>;

/** The details in the sheet's order; `long` ones are a few lines of text */
const FIELDS: { key: TextKey; label: string; long: boolean }[] = [
  { key: 'alignment', label: 'Alignment', long: false },
  { key: 'personality', label: 'Personality traits', long: true },
  { key: 'ideals', label: 'Ideals', long: true },
  { key: 'bonds', label: 'Bonds', long: true },
  { key: 'flaws', label: 'Flaws', long: true },
  { key: 'appearance', label: 'Appearance', long: true },
  { key: 'backstory', label: 'Backstory', long: true },
];

/**
 * The character's name and details (alignment, personality, backstory, ...): read, or Edit to change
 * them (owner and editors). Save sends the version shown (If-Match); `changed` asks the page to reload.
 */
@Component({
  selector: 'lib-dnd-character-details',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    TextFieldModule,
  ],
  templateUrl: './character-details.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCharacterDetailsComponent {
  private readonly api = inject(DndCharacterApiService);

  readonly character = input.required<Character>();

  readonly changed = output<void>();

  protected readonly fields = FIELDS;

  protected readonly editing = signal(false);

  protected readonly saving = signal(false);

  protected readonly error = signal<string | null>(null);

  /** The owner and editors (an API without `viewer` predates sharing: the caller owns it) */
  protected readonly canEdit = computed(() => this.character().viewer?.can_edit ?? true);

  /** The name and the text fields, following the character when the server's changes */
  protected readonly draft = linkedSignal(() => ({
    name: this.character().name,
    text: textOf(this.character().details),
  }));
  protected readonly detailsForm = form(
    this.draft,
    (fields) => {
      required(fields.name);
      // blank counts as missing
      pattern(fields.name, /\S/);
    },
    { submission: { action: async () => this.saveDetails(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );
  /** a text field's field tree, for the template's loop */
  protected readonly textFields = {
    alignment: this.detailsForm.text.alignment,
    personality: this.detailsForm.text.personality,
    ideals: this.detailsForm.text.ideals,
    bonds: this.detailsForm.text.bonds,
    flaws: this.detailsForm.text.flaws,
    appearance: this.detailsForm.text.appearance,
    backstory: this.detailsForm.text.backstory,
  };

  /** The details that have text, for reading */
  protected readonly filled = computed(() =>
    FIELDS.map((field) => ({ ...field, text: this.character().details[field.key]?.trim() ?? '' })).filter(
      (field) => field.text,
    ),
  );

  onEdit(): void {
    this.draft.set({ name: this.character().name, text: textOf(this.character().details) });
    this.detailsForm().reset();
    this.editing.set(true);
  }

  onCancel(): void {
    this.editing.set(false);
    this.error.set(null);
  }

  private saveDetails(): void {
    const character = this.character();
    const name = this.draft().name.trim();
    // keeps what the form doesn't show (portrait); an emptied field is dropped
    const details: Details = { ...character.details };
    for (const field of FIELDS) {
      const text = this.draft().text[field.key].trim();
      if (text) details[field.key] = text;
      else delete details[field.key];
    }
    this.saving.set(true);
    this.error.set(null);
    this.api.patch(character.id, { name, details }, character.version).subscribe({
      next: () => {
        this.saving.set(false);
        this.editing.set(false);
        this.changed.emit();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.error.set(getErrorMessage(error));
      },
    });
  }
}

function textOf(details: Details): Text {
  const text = {} as Text;
  for (const field of FIELDS) text[field.key] = details[field.key] ?? '';
  return text;
}
