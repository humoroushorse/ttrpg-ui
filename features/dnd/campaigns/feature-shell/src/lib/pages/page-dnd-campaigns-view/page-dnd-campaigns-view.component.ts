import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  Resource,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { form, FormRoot, required } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Observable } from 'rxjs';
import { pageMeta } from '@ttrpg-ui/shared/core/util';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { SharedFormsSingleSelectComponent } from '@ttrpg-ui/shared/forms/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCampaignApiService, DndCampaignsStore } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndCharacterApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { rulesSummary } from '../../rules/rules-text';
import { DndCampaignGiftComponent } from '../../members/campaign-gift.component';
import { DndCampaignInventoryComponent } from '../../inventory/campaign-inventory.component';
import { DndCampaignInvitesComponent } from '../../members/campaign-invites.component';
import { DndCampaignMembersComponent } from '../../members/campaign-members.component';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Campaign = DndCampaignModels.Campaigns.CampaignSchema;
type CampaignCharacter = DndCampaignModels.Campaigns.CampaignCharacter;
type CharacterIssue = DndCampaignModels.Campaigns.CharacterIssue;
/** adding a character, or another change to the characters */
type Saving = 'add' | 'change';

/** `value()` throws while a resource is in error, so read it through this */
const valueOf = <T>(resource: Resource<T | undefined>): T | undefined =>
  resource.hasValue() ? resource.value() : undefined;

/** Enough of the caller's characters to pick from (the list API pages at most this many) */
const MY_CHARACTERS_LIMIT = 200;

/**
 * A campaign: its description, its rules in words, and its characters with what breaks the rules.
 * The DM approves an issue as an exception (or takes it back), adds one of their characters (the
 * API refuses one that breaks the rules, listing why), or takes one out (it goes back to its own rules).
 */
@Component({
  selector: 'lib-page-dnd-campaigns-view',
  imports: [
    FormRoot,
    // only for the shared select, which can't bind a Signal Forms field
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    SharedFormsSingleSelectComponent,
    DndCampaignGiftComponent,
    DndCampaignInventoryComponent,
    DndCampaignInvitesComponent,
    DndCampaignMembersComponent,
  ],
  templateUrl: './page-dnd-campaigns-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndCampaignsViewComponent {
  private readonly router = inject(Router);

  private readonly confirm = inject(SharedConfirmService);

  private readonly api = inject(DndCampaignApiService);

  private readonly characterApi = inject(DndCharacterApiService);

  protected readonly store = inject(DndCampaignsStore);

  /** Route resource (`campaignRouteResources`) */
  readonly campaign = input.required<Resource<Campaign | undefined>>();

  /** Keeps the last campaign on screen while the next one loads */
  protected readonly shown = linkedSignal<Campaign | undefined, Campaign | undefined>({
    source: () => valueOf(this.campaign()),
    computation: (value, previous) => value ?? previous?.value,
  });

  protected readonly rules = computed(() => {
    const campaign = this.shown();
    return campaign ? rulesSummary(campaign.rules) : [];
  });

  protected readonly characterRoute = DndCharacterModels.Characters.characterRoute;

  /** Bumped after each change to the campaign's members or characters */
  private readonly version = signal(0);

  protected readonly members = rxResource({
    params: () => {
      const id = this.shown()?.id;
      return id ? { id, version: this.version() } : undefined;
    },
    stream: ({ params }) => this.api.getMembers(params.id),
  });

  /** The caller's user id, from their own member row */
  protected readonly myId = computed(() =>
    this.members.hasValue() ? (this.members.value().entities.find((m) => m.me)?.user_id ?? null) : null,
  );

  protected readonly isDM = computed(() => this.shown()?.role === 'dm');
  /** The campaign's table, opened in its own tab */
  protected readonly tableLink = computed(() => {
    const campaign = this.shown();
    return campaign ? DndVttModels.Vtt.vttTableRoute(campaign.id) : null;
  });

  protected readonly isOwner = computed(() => !!this.myId() && this.shown()?.owner_id === this.myId());

  protected readonly canInvite = computed(() => this.isDM() || this.shown()?.settings.access.invite === 'members');

  /** The character id the gift form is open for */
  protected readonly givingTo = signal<string | null>(null);

  protected readonly notice = signal<string | null>(null);

  protected readonly characters = rxResource({
    params: () => {
      const id = this.shown()?.id;
      return id ? { id, version: this.version() } : undefined;
    },
    stream: ({ params }) => this.api.getCharacters(params.id),
  });

  protected readonly myCharacters = rxResource({
    params: () => ({ version: this.version() }),
    stream: () => this.characterApi.getList({ limit: MY_CHARACTERS_LIMIT, offset: 0, sort: null, filters: {} }),
  });

  /** The caller's own characters in no campaign (not the ones they only edit) */
  protected readonly charactersToAdd = computed(() =>
    this.myCharacters.hasValue()
      ? this.myCharacters.value().entities.filter((c) => !c.campaign_id && c.viewer?.owner !== false)
      : [],
  );

  protected readonly characterPick = signal<{ characterId: string | null }>({ characterId: null });

  protected readonly addCharacterForm = form(this.characterPick, (pick) => required(pick.characterId), {
    submission: { action: async () => this.addCharacter(), onInvalid: SharedFormSubmit.focusFirstInvalid },
  });

  /** The request in flight, if any */
  protected readonly saving = signal<Saving | null>(null);

  protected readonly error = signal<string | null>(null);

  /** Why the API refused to add a character: what breaks the rules */
  protected readonly refused = signal<CharacterIssue[]>([]);

  protected readonly errorMessage = computed(() => {
    const error = this.campaign().error();
    if (!error) return null;
    return error instanceof HttpErrorResponse && error.status === 404 ? 'Campaign not found.' : getErrorMessage(error);
  });

  constructor() {
    pageMeta(() => {
      const campaign = this.shown();
      return {
        title: [campaign?.name ?? 'Campaign', 'Campaigns'],
        description: campaign ? `${campaign.name}, a campaign.` : 'View a campaign.',
      };
    });
  }

  refresh(): void {
    this.version.update((v) => v + 1);
  }

  /** Left the campaign: it's no longer theirs to see */
  onLeft(): void {
    this.router.navigate(['/', 'dnd', 'campaigns']);
  }

  onGiven(character: CampaignCharacter): void {
    this.givingTo.set(null);
    this.notice.set(`Given to ${character.name}.`);
  }

  /** the shared select can't bind the field, so it's set from the select's change */
  protected onPickCharacter(characterId: string | null): void {
    const field = this.addCharacterForm.characterId();
    field.value.set(characterId);
    field.markAsTouched();
  }

  private addCharacter(): void {
    const campaign = this.shown();
    const characterId = this.characterPick().characterId;
    if (this.saving() || !campaign || !characterId) return;
    this.run('add', this.api.addCharacter(campaign.id, characterId), () => {
      this.characterPick.set({ characterId: null });
      this.addCharacterForm().reset();
    });
  }

  onTakeOut(campaign: Campaign, character: CampaignCharacter): void {
    this.confirm
      .ask({
        title: `Take ${character.name} out of ${campaign.name}?`,
        message: 'It goes back to its own rules, and its tokens leave the table.',
        confirm: 'Take out',
        danger: true,
      })
      .subscribe((yes) => yes && this.run('change', this.api.removeCharacter(campaign.id, character.id)));
  }

  onApprove(campaign: Campaign, character: CampaignCharacter, issue: CharacterIssue): void {
    this.run('change', this.api.approveException(campaign.id, character.id, issue.id));
  }

  onTakeBack(campaign: Campaign, character: CampaignCharacter, issue: CharacterIssue): void {
    this.run('change', this.api.revokeException(campaign.id, character.id, issue.id));
  }

  onDeleteClicked(campaign: Campaign): void {
    this.confirm
      .ask({
        title: `Delete ${campaign.name}?`,
        message: 'Nobody can open it or its table afterwards.',
        confirm: 'Delete',
        danger: true,
      })
      .subscribe((yes) => {
        if (!yes) return;
        this.store.delete({ entity: campaign, onDeleted: () => this.router.navigate(['/', 'dnd', 'campaigns']) });
      });
  }

  private run(saving: Saving, write: Observable<unknown>, done?: () => void): void {
    this.saving.set(saving);
    this.error.set(null);
    this.notice.set(null);
    this.refused.set([]);
    write.subscribe({
      next: () => {
        this.saving.set(null);
        done?.();
        this.version.update((v) => v + 1);
      },
      error: (error: unknown) => {
        this.saving.set(null);
        this.error.set(getErrorMessage(error));
        const issues = error instanceof HttpErrorResponse ? error.error?.issues : undefined;
        this.refused.set(Array.isArray(issues) ? issues : []);
      },
    });
  }
}
