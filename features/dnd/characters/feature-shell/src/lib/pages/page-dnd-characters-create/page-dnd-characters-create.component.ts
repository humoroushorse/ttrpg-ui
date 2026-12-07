import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { form, FormField, FormRoot, pattern, required } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { pageMeta } from '@ttrpg-ui/shared/core/util';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndCharactersStore } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndCampaignApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';

/** Enough of the caller's campaigns to pick from */
const CAMPAIGNS_LIMIT = 100;

/**
 * A new character: its name, and optionally a campaign (which supplies the rules). It starts at
 * level 1 with the rules' default (point buy, all 8s) and no class; the sheet then lists every
 * choice it needs.
 */
@Component({
  selector: 'lib-page-dnd-characters-create',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    RouterLink,
  ],
  templateUrl: './page-dnd-characters-create.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndCharactersCreateComponent {
  private readonly router = inject(Router);

  private readonly campaignApi = inject(DndCampaignApiService);

  protected readonly store = inject(DndCharactersStore);

  /** The `?campaign=` query param: a campaign page's "new character for this campaign" */
  readonly campaign = input<string>();

  protected readonly name = signal('');
  protected readonly nameForm = form(
    this.name,
    (name) => {
      required(name);
      // blank counts as missing
      pattern(name, /\S/);
    },
    { submission: { action: async () => this.createCharacter(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  protected readonly campaignId = linkedSignal<string | null>(() => this.campaign() ?? null);

  protected readonly campaigns = rxResource({
    stream: () => this.campaignApi.getList({ limit: CAMPAIGNS_LIMIT, offset: 0, sort: null, filters: {} }),
  });

  private readonly submitted = signal(false);

  /** The API's problem, once the user has submitted */
  protected readonly errorMessage = computed(() => (this.submitted() ? this.store.error() : null));

  constructor() {
    pageMeta(() => ({ title: ['Create Character', 'Characters'], description: 'Create a character.' }));
  }

  private createCharacter(): void {
    if (this.store.loading()) return;
    this.submitted.set(true);
    this.store.create({
      body: { name: this.name().trim(), campaign_id: this.campaignId() },
      onCreated: (character) => this.router.navigate(DndCharacterModels.Characters.characterRoute(character)),
    });
  }
}
