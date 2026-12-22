import { ChangeDetectionStrategy, Component, computed, DOCUMENT, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { form, FormField, FormRoot, pattern, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { of } from 'rxjs';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCampaignApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { SharedDatePipe } from '@ttrpg-ui/shared/date/util';

type Campaign = DndCampaignModels.Campaigns.CampaignSchema;
type Lifetime = DndCampaignModels.Campaigns.InviteLifetime;
type Saving = 'link' | 'user' | 'revoke';

const OPEN_FOR_OPTIONS: { value: Lifetime; label: string }[] = [
  { value: '1h', label: '1 hour' },
  { value: '1d', label: '1 day' },
  { value: '7d', label: '7 days' },
];

interface NewLink {
  /** a user invite stays open as long */
  openFor: Lifetime;
  /** empty: no limit */
  maxUses: number | null;
}

/**
 * Inviting players: a link (open for an hour, a day or a week, with an optional use limit, shown once),
 * or an invite for one user by username, which waits for them to accept. DMs also see the open
 * invites and revoke them. Shown to whoever may invite (the DMs, or every member when the campaign
 * allows it).
 */
@Component({
  selector: 'lib-dnd-campaign-invites',
  imports: [
    SharedDatePipe,
    FormField,
    FormRoot,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
  ],
  templateUrl: './campaign-invites.component.html',
  styleUrl: './campaign-invites.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCampaignInvitesComponent {
  private readonly api = inject(DndCampaignApiService);

  private readonly document = inject(DOCUMENT);

  readonly campaign = input.required<Campaign>();

  protected readonly openForOptions = OPEN_FOR_OPTIONS;

  protected readonly newLink = signal<NewLink>({ openFor: '1d', maxUses: null });

  protected readonly linkForm = form(this.newLink, (link) => SharedFormRules.wholeNumber(link.maxUses, { min: 1 }), {
    submission: { action: async () => this.makeLink(), onInvalid: SharedFormSubmit.focusFirstInvalid },
  });

  protected readonly userInvite = signal({ username: '' });

  protected readonly userInviteForm = form(
    this.userInvite,
    (invite) => {
      required(invite.username);
      // blank counts as missing
      pattern(invite.username, /\S/);
    },
    { submission: { action: async () => this.inviteUser(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  /** the link just made: its token is shown only now */
  protected readonly inviteLink = signal<string | null>(null);

  protected readonly copied = signal(false);

  /** the request in flight, if any */
  protected readonly saving = signal<Saving | null>(null);

  protected readonly error = signal<string | null>(null);

  protected readonly notice = signal<string | null>(null);

  private readonly version = signal(0);

  protected readonly isDM = computed(() => this.campaign().role === 'dm');

  /** The open invites, for the DMs */
  protected readonly invites = rxResource({
    params: () => ({ id: this.campaign().id, dm: this.isDM(), version: this.version() }),
    stream: ({ params }) => (params.dm ? this.api.getInvites(params.id) : of({ entities: [] })),
  });

  private makeLink(): void {
    if (this.saving()) return;
    const { openFor, maxUses } = this.newLink();
    this.start('link');
    this.api.createInvite(this.campaign().id, { expires_in: openFor, max_uses: maxUses }).subscribe({
      next: (created) => {
        const base = this.document.baseURI.replace(/\/$/, '');
        this.inviteLink.set(created.token ? `${base}/dnd/campaigns/join/${created.token}` : null);
        // the next link starts from the same choices
        this.linkForm().reset();
        this.done();
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  private inviteUser(): void {
    if (this.saving()) return;
    const username = this.userInvite().username.trim();
    this.start('user');
    this.api.createInvite(this.campaign().id, { expires_in: this.newLink().openFor, username }).subscribe({
      next: () => {
        this.userInvite.set({ username: '' });
        this.userInviteForm().reset();
        this.notice.set(`Invited ${username}. It shows on their Campaigns page until they accept or decline.`);
        this.done();
      },
      error: (error: unknown) => this.fail(error),
    });
  }

  onRevoke(inviteId: string): void {
    if (this.saving()) return;
    this.start('revoke');
    this.api.revokeInvite(this.campaign().id, inviteId).subscribe({
      next: () => this.done(),
      error: (error: unknown) => this.fail(error),
    });
  }

  async onCopy(link: string): Promise<void> {
    await navigator.clipboard.writeText(link);
    this.copied.set(true);
  }

  private start(saving: Saving): void {
    this.saving.set(saving);
    this.error.set(null);
    this.notice.set(null);
    this.copied.set(false);
  }

  private done(): void {
    this.saving.set(null);
    this.version.update((v) => v + 1);
  }

  private fail(error: unknown): void {
    this.saving.set(null);
    this.error.set(getErrorMessage(error));
  }
}
