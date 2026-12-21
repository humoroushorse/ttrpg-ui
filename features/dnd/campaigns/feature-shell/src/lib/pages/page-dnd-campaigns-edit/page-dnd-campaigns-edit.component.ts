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
import { form, FormField, FormRoot, pattern, required } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { TextFieldModule } from '@angular/cdk/text-field';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { pageMeta } from '@ttrpg-ui/shared/core/util';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCampaignApiService, DndCampaignsStore } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndCampaignRulesFormComponent } from '../../rules/rules-form.component';
import { DndCampaignDayPartsFormComponent } from '../../day-parts/day-parts-form.component';

type Campaign = DndCampaignModels.Campaigns.CampaignSchema;
type CampaignCharacter = DndCampaignModels.Campaigns.CampaignCharacter;
type Rules = DndCharacterModels.Rules.Rules;

interface CampaignFields {
  name: string;
  description: string;
  whoCanInvite: DndCampaignModels.Campaigns.InviteSetting;
  partySheets: DndCampaignModels.Campaigns.PartySheetsSetting;
  dice: DndCampaignModels.Campaigns.DiceSetting;
}

/** Earth's hours, with Twilight after Dusk (go_dnd `clock.DefaultParts`), for a campaign read before it had them */
const DEFAULT_DAY_PARTS: readonly DndCampaignModels.Campaigns.DayPart[] = [
  { name: 'Midnight', start: 0 },
  { name: 'Dawn', start: 300, role: 'dawn' },
  { name: 'Morning', start: 420 },
  { name: 'Midday', start: 660 },
  { name: 'Afternoon', start: 780 },
  { name: 'Dusk', start: 1020, role: 'dusk' },
  { name: 'Twilight', start: 1080 },
  { name: 'Evening', start: 1140 },
  { name: 'Night', start: 1320 },
];

/** `value()` throws while a resource is in error, so read it through this */
const valueOf = <T>(resource: Resource<T | undefined>): T | undefined =>
  resource.hasValue() ? resource.value() : undefined;

/**
 * A campaign's name, description and rules. Save first asks the API what the new rules would flag;
 * when a character would break them, it lists them and waits for "Save anyway". Tightening keeps every
 * existing pick: each one becomes a warning the DM can approve or the player can fix.
 */
@Component({
  selector: 'lib-page-dnd-campaigns-edit',
  imports: [
    FormField,
    FormRoot,
    RouterLink,
    TextFieldModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    DndCampaignRulesFormComponent,
    DndCampaignDayPartsFormComponent,
  ],
  templateUrl: './page-dnd-campaigns-edit.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndCampaignsEditComponent {
  private readonly router = inject(Router);

  private readonly api = inject(DndCampaignApiService);

  protected readonly store = inject(DndCampaignsStore);

  /** Route resource (`campaignRouteResources`) */
  readonly campaign = input.required<Resource<Campaign | undefined>>();

  protected readonly loaded = computed(() => valueOf(this.campaign()));

  protected readonly viewRoute = DndCampaignModels.Campaigns.campaignRoute;

  /** The loaded campaign's, until changed here */
  protected readonly fields = linkedSignal<CampaignFields>(() => {
    const campaign = this.loaded();
    return {
      name: campaign?.name ?? '',
      description: campaign?.description ?? '',
      whoCanInvite: campaign?.settings.access.invite ?? 'dms',
      partySheets: campaign?.settings.access.party_sheets ?? 'summary',
      dice: campaign?.settings.play?.dice ?? 'app',
    };
  });

  protected readonly campaignForm = form(
    this.fields,
    (fields) => {
      required(fields.name);
      // blank counts as missing
      pattern(fields.name, /\S/);
    },
    { submission: { action: async () => this.checkAndSave(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  protected readonly rules = linkedSignal<Rules | undefined>(() => this.loaded()?.rules);
  protected readonly dayParts = linkedSignal(() => this.loaded()?.settings.play?.day_parts ?? DEFAULT_DAY_PARTS);
  protected readonly defaultDayParts = DEFAULT_DAY_PARTS;

  /** The rules last checked (as JSON) and the characters with unapproved issues under them */
  private readonly checked = signal<{ rules: string; flagged: CampaignCharacter[] } | null>(null);

  /** What the checked rules flag, while they're still the ones in the form */
  protected readonly flagged = computed(() => {
    const checked = this.checked();
    return checked && checked.rules === JSON.stringify(this.rules()) ? checked.flagged : null;
  });

  protected readonly checking = signal(false);

  private readonly checkError = signal<string | null>(null);

  private readonly submitted = signal(false);

  protected readonly loadError = computed(() => {
    const error = this.campaign().error();
    if (!error) return null;
    return error instanceof HttpErrorResponse && error.status === 404 ? 'Campaign not found.' : getErrorMessage(error);
  });

  protected readonly errorMessage = computed(() => this.checkError() ?? (this.submitted() ? this.store.error() : null));

  constructor() {
    pageMeta(() => ({
      title: [`Edit ${this.loaded()?.name ?? 'Campaign'}`, 'Campaigns'],
      description: 'Edit a campaign.',
    }));
  }

  protected unapproved(character: CampaignCharacter): string[] {
    return character.issues.filter((i) => !i.approved).map((i) => `${i.name} (${i.category}): ${i.reason}`);
  }

  /** Checks the rules first; saves when nothing new is flagged, or when the check was already shown */
  private checkAndSave(): void {
    const campaign = this.loaded();
    const rules = this.rules();
    if (!campaign || !rules || this.store.loading() || this.checking()) return;
    if (this.flagged()) {
      this.save(campaign, rules);
      return;
    }
    this.checking.set(true);
    this.checkError.set(null);
    this.api.previewRules(campaign.id, rules).subscribe({
      next: (list) => {
        this.checking.set(false);
        const flagged = list.entities.filter((c) => c.issues.some((i) => !i.approved));
        this.checked.set({ rules: JSON.stringify(rules), flagged });
        if (!flagged.length) this.save(campaign, rules);
      },
      error: (error: unknown) => {
        this.checking.set(false);
        this.checkError.set(getErrorMessage(error));
      },
    });
  }

  private save(campaign: Campaign, rules: Rules): void {
    const fields = this.fields();
    this.submitted.set(true);
    this.store.update({
      id: campaign.id,
      body: {
        name: fields.name.trim(),
        description: fields.description.trim(),
        rules,
        settings: {
          access: { invite: fields.whoCanInvite, party_sheets: fields.partySheets },
          play: { dice: fields.dice, day_parts: [...this.dayParts()] },
        },
      },
      onUpdated: (updated) => this.router.navigate(DndCampaignModels.Campaigns.campaignRoute(updated)),
    });
  }
}
