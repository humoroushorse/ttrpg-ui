import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { disabled, form, FormField, FormRoot, pattern, required } from '@angular/forms/signals';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { Observable } from 'rxjs';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCampaignApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndCharacterApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { SharedDatePipe } from '@ttrpg-ui/shared/date/util';

type Character = DndCharacterModels.Characters.CharacterDetail;
type Editor = DndCharacterModels.Characters.CharacterEditor;
type Member = DndCampaignModels.Campaigns.CampaignMember;
type Lifetime = NonNullable<DndCharacterModels.Characters.CharacterTransferOffer['expires_in']>;

const LIFETIMES: { value: Lifetime; label: string }[] = [
  { value: '1h', label: '1 hour' },
  { value: '1d', label: '1 day' },
  { value: '7d', label: '7 days' },
];

/** DM or Player (the campaign's owner is a DM; "Owner" here would read as the character's) */
const roleLabel = (member: Member): string => (member.role === 'dm' ? 'DM' : 'Player');

/**
 * Who else can edit the character, and handing it over. The owner adds editors by username (its
 * campaign's members are suggested, with their role) and takes them off; offers the character to
 * someone, who becomes its owner on accepting; and cancels a pending offer. An editor can take
 * themselves off (`left`: the page goes back to the list).
 */
@Component({
  selector: 'lib-dnd-character-sharing',
  imports: [
    SharedDatePipe,
    FormField,
    FormRoot,
    MatAutocompleteModule,
    MatButtonModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatTooltipModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
  ],
  templateUrl: './character-sharing.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCharacterSharingComponent {
  private readonly api = inject(DndCharacterApiService);

  private readonly confirm = inject(SharedConfirmService);

  private readonly campaignApi = inject(DndCampaignApiService);

  readonly character = input.required<Character>();

  readonly left = output<void>();

  protected readonly lifetimes = LIFETIMES;

  protected readonly roleLabel = roleLabel;

  protected readonly owner = computed(() => !!this.character().viewer?.can_manage);

  protected readonly editors = rxResource({
    params: () => {
      const character = this.character();
      return character.viewer?.can_manage || character.viewer?.editor ? character.id : undefined;
    },
    stream: ({ params }) => this.api.getEditors(params),
  });

  protected readonly editorList = computed(() => (this.editors.hasValue() ? this.editors.value().entities : []));

  /** Its campaign's members, to suggest (the owner's view) */
  protected readonly members = rxResource({
    params: () => (this.owner() ? (this.character().campaign_id ?? undefined) : undefined),
    stream: ({ params }) => this.campaignApi.getMembers(params),
  });

  private readonly memberById = computed(
    () => new Map((this.members.hasValue() ? this.members.value().entities : []).map((m) => [m.user_id, m])),
  );

  protected readonly transfer = rxResource({
    params: () => (this.owner() ? this.character().id : undefined),
    stream: ({ params }) => this.api.getTransfer(params),
  });

  protected readonly pending = computed(() => (this.transfer.hasValue() ? this.transfer.value().transfer : null));

  protected readonly expiresIn = signal<Lifetime>('7d');

  protected readonly addEditorModel = signal({ username: '' });
  protected readonly addEditorForm = form(
    this.addEditorModel,
    (editor) => {
      required(editor.username);
      // blank counts as missing
      pattern(editor.username, /\S/);
      disabled(editor.username, { when: () => this.saving() });
    },
    { submission: { action: async () => this.addEditor(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  protected readonly offerModel = signal({ username: '' });
  protected readonly offerForm = form(
    this.offerModel,
    (offer) => {
      required(offer.username);
      pattern(offer.username, /\S/);
      disabled(offer.username, { when: () => this.saving() });
    },
    { submission: { action: async () => this.offerCharacter(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  protected readonly editorSuggestions = computed(() =>
    this.suggest(this.addEditorModel().username, new Set(this.editorList().map((editor) => editor.user_id))),
  );

  protected readonly transferSuggestions = computed(() => this.suggest(this.offerModel().username, new Set()));

  protected readonly saving = signal(false);

  protected readonly error = signal<string | null>(null);

  /** The editor's campaign role tag, when they're in the character's campaign */
  protected memberOf(userId: string): Member | undefined {
    return this.memberById().get(userId);
  }

  private addEditor(): void {
    if (this.saving()) return;
    const username = this.addEditorModel().username.trim();
    this.run(this.api.addEditor(this.character().id, { username }), (list) => {
      this.editors.set(list);
      this.addEditorModel.set({ username: '' });
      this.addEditorForm().reset();
    });
  }

  protected onRemoveEditor(editor: Editor): void {
    this.run(this.api.removeEditor(this.character().id, editor.user_id), (list) => this.editors.set(list));
  }

  protected onStopEditing(): void {
    const me = this.editorList().find((editor) => editor.me);
    if (!me) return;
    this.confirm
      .ask({
        title: `Stop editing ${this.character().name}?`,
        message: 'Its owner can add you again.',
        confirm: 'Stop editing',
        danger: true,
      })
      .subscribe((yes) => {
        if (yes) this.run(this.api.removeEditor(this.character().id, me.user_id), () => this.left.emit());
      });
  }

  private offerCharacter(): void {
    if (this.saving()) return;
    const username = this.offerModel().username.trim();
    this.confirm
      .ask({
        title: `Offer ${this.character().name} to ${username}?`,
        message: 'It becomes theirs when they accept.',
        confirm: 'Offer',
      })
      .subscribe((yes) => {
        if (!yes) return;
        this.run(this.api.offerTransfer(this.character().id, { username, expires_in: this.expiresIn() }), (offer) => {
          this.transfer.set(offer);
          this.offerModel.set({ username: '' });
          this.offerForm().reset();
        });
      });
  }

  protected onCancelOffer(): void {
    this.run(this.api.cancelTransfer(this.character().id), (offer) => this.transfer.set(offer));
  }

  /** Campaign members matching what's typed, not the caller and not `taken` */
  private suggest(term: string, taken: Set<string>): Member[] {
    const query = term.trim().toLowerCase();
    return [...this.memberById().values()].filter(
      (member) =>
        !member.me && !taken.has(member.user_id) && !!member.username && member.username.toLowerCase().includes(query),
    );
  }

  private run<T>(write: Observable<T>, done: (value: T) => void): void {
    this.saving.set(true);
    this.error.set(null);
    write.subscribe({
      next: (value) => {
        this.saving.set(false);
        done(value);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.error.set(getErrorMessage(error));
      },
    });
  }
}
