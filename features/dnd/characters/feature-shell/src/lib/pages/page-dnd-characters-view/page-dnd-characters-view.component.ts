import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  Resource,
  ResourceRef,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { pageMeta } from '@ttrpg-ui/shared/core/util';
import { SharedDatePipe } from '@ttrpg-ui/shared/date/util';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import {
  DndCharacterApiService,
  DndCharactersStore,
  DndRollChoices,
  DndRollSituation,
} from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCampaignApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndOfflineCopies } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndPreparedSpellsComponent } from '../../spells/prepared-spells.component';
import { DndCharacterSpellsComponent } from '../../spells/character-spells.component';
import { DndSheetActionsComponent } from '../../sheet/sheet-actions.component';
import { DndSheetBelowComponent } from '../../sheet/sheet-below.component';
import { DndSheetFeaturesComponent } from '../../sheet/sheet-features.component';
import { DndSheetInventoryComponent } from '../../sheet/sheet-inventory.component';
import { sectionsIn } from '../../sheet/sheet-layout';
import { DndSheetSideComponent } from '../../sheet/sheet-side.component';
import { DndSheetSidePanelComponent } from '../../sheet/sheet-side-panel.component';
import { DndSheetStatsComponent } from '../../sheet/sheet-stats.component';
import { viewOf } from '../../sheet/sheet-view';
import { DndSheetRolls } from '../../sheet/sheet-rolls';
import { DndSheetPlay } from '../../sheet/sheet-play';
import { DndSheetPanel } from '../../sheet/sheet-panel';
import { DndSheetRollsButtonComponent } from '../../sheet/sheet-rolls-button.component';

/** the page width the side panel goes beside the sheet at, pushing it over; narrower, it opens over it */
const PANEL_BESIDE_REM = 84;

type Character = DndCharacterModels.Characters.CharacterDetail;
type Sheet = DndCharacterModels.Sheet.CharacterSheet;

/** `value()` throws while a resource is in error, so read it through this */
const valueOf = <T>(resource: Resource<T | undefined>): T | undefined =>
  resource.hasValue() ? resource.value() : undefined;

/**
 * A character's sheet (docs/vtt/lld-dnd.md, "The sheet's Actions tab and limited uses"): the header, the stats on
 * every tab, the side column, the tabs (`?tab=`, Actions by default), and the panels below, all from SHEET_LAYOUT
 */
@Component({
  selector: 'lib-page-dnd-characters-view',
  imports: [
    SharedDatePipe,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressBarModule,
    MatSelectModule,
    MatSidenavModule,
    MatTabsModule,
    MatTooltipModule,
    DndCharacterSpellsComponent,
    DndPreparedSpellsComponent,
    DndSheetActionsComponent,
    DndSheetBelowComponent,
    DndSheetFeaturesComponent,
    DndSheetInventoryComponent,
    DndSheetSideComponent,
    DndSheetSidePanelComponent,
    DndSheetStatsComponent,
    DndSheetRollsButtonComponent,
  ],
  providers: [DndRollChoices, DndRollSituation, DndSheetPanel, DndSheetRolls, DndSheetPlay],
  templateUrl: './page-dnd-characters-view.component.html',
  styleUrl: './page-dnd-characters-view.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDndCharactersViewComponent {
  private readonly router = inject(Router);

  private readonly confirm = inject(SharedConfirmService);

  private readonly notifications = inject(SharedNotificationService);

  protected readonly store = inject(DndCharactersStore);

  private readonly api = inject(DndCharacterApiService);

  private readonly campaignApi = inject(DndCampaignApiService);
  /** the side panel (rolls, the log), open or not in this browser */
  protected readonly panel = inject(DndSheetPanel);
  /** where focus goes once the strip and the panel have swapped, by the viewer's click */
  protected readonly focusOnSwap = signal<'panel' | 'strip' | null>(null);
  private readonly stripExpand = viewChild<unknown, ElementRef<HTMLElement>>('stripExpand', { read: ElementRef });
  private readonly sidePanel = viewChild<unknown, ElementRef<HTMLElement>>('sidePanel', { read: ElementRef });

  protected expandPanel(): void {
    this.focusOnSwap.set('panel');
    this.panel.setOpen(true);
  }

  protected collapsePanel(): void {
    this.focusOnSwap.set('strip');
    this.panel.setOpen(false);
  }
  /** Route resource (`characterRouteResources`): the build */
  readonly character = input.required<ResourceRef<Character | undefined>>();

  /** Route resource: the computed sheet, at `?level=` or the current level */
  readonly sheet = input.required<ResourceRef<Sheet | undefined>>();

  private readonly copies = inject(DndOfflineCopies);

  /** The campaign it's in, for the header's link and who rolls (offline: as last loaded) */
  protected readonly campaignOf = rxResource({
    params: () => {
      const character = this.shownCharacter();
      return character?.campaign_id ? { characterId: character.id, campaignId: character.campaign_id } : undefined;
    },
    stream: ({ params }) =>
      this.copies.withCopy(params.characterId, 'campaign', this.campaignApi.getById(params.campaignId)),
  });

  /** offline: when the copy shown was loaded */
  protected readonly copiedAt = computed(() => {
    const id = this.shownCharacter()?.id;
    return id ? (this.copies.shownFromCopy().get(id) ?? null) : null;
  });

  protected readonly campaignRoute = DndCampaignModels.Campaigns.campaignRoute;

  /** A prepared-spell toggle is saving */
  protected readonly savingSpell = signal(false);

  protected readonly spellError = signal<string | null>(null);

  /** Keep the last ones on screen while the next load, e.g. when switching the level */
  protected readonly shownCharacter = linkedSignal<Character | undefined, Character | undefined>({
    source: () => valueOf(this.character()),
    computation: (value, previous) => value ?? previous?.value,
  });

  protected readonly shownSheet = linkedSignal<Sheet | undefined, Sheet | undefined>({
    source: () => valueOf(this.sheet()),
    computation: (value, previous) => value ?? previous?.value,
  });

  protected readonly view = computed(() => {
    const sheet = this.shownSheet();
    const character = this.shownCharacter();
    return sheet && character ? viewOf(sheet, character) : undefined;
  });

  /** The tabs: Spells only for a character that casts or has spells */
  protected readonly tabs = computed(() => {
    const sheet = this.shownSheet();
    const casts = !!sheet && (!!sheet.spellcasting || sheet.spells.length > 0 || !!this.view()?.prepared.length);
    return sectionsIn('tab').filter((tab) => tab.id !== 'spells' || casts);
  });

  private readonly tabParam = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });

  /** `?tab=`; none, or one not shown, is the first */
  protected readonly tabIndex = computed(() =>
    Math.max(
      0,
      this.tabs().findIndex((tab) => tab.id === this.tabParam().get('tab')),
    ),
  );

  /** The owner and editors (an API without `viewer` predates sharing: the caller owns it) */
  protected readonly canEdit = computed(() => this.shownCharacter()?.viewer?.can_edit ?? true);

  /** The planned levels the sheet can be viewed at */
  protected readonly levels = computed(() => (this.shownCharacter()?.levels ?? []).map((l) => l.level));

  protected readonly errorMessage = computed(() => {
    const error = this.character().error() ?? this.sheet().error();
    if (!error) return null;
    return error instanceof HttpErrorResponse && error.status === 404 ? 'Character not found.' : getErrorMessage(error);
  });

  /** whose rolls the sheet makes; set once the character (and its campaign, when it has one) is read */
  protected readonly rolls = inject(DndSheetRolls);
  /** its card: hit points, effects, slots and uses, read again after each change */
  private readonly sheetPlay = inject(DndSheetPlay);

  constructor() {
    effect(() => {
      const character = this.shownCharacter();
      const atCurrentLevel = this.shownSheet()?.level === character?.current_level;
      this.sheetPlay.target.set(
        character
          ? {
              characterId: character.id,
              campaignId: character.campaign_id ?? null,
              dm: character.viewer?.campaign_role === 'dm',
              atCurrentLevel,
            }
          : null,
      );
    });
    // rolls go to its campaign's log, made by its owner or a DM, or with no campaign to its own log, made by whoever
    // may edit it; at the level the server rolls (its current one)
    effect(() => {
      const character = this.shownCharacter();
      const campaign = valueOf(this.campaignOf);
      const viewer = character?.viewer;
      const inCampaign = !!character?.campaign_id;
      const mayRoll = inCampaign ? !!viewer && (viewer.owner || viewer.campaign_role === 'dm') : this.canEdit();
      const current = this.shownSheet()?.level === character?.current_level;
      // who rolls: the campaign's setting, or with none the character's own (Dice on the Next roll card)
      const dice = (inCampaign ? campaign?.settings.play?.dice : character?.play?.dice) ?? 'app';
      this.rolls.target.set(
        character && (!inCampaign || campaign)
          ? {
              characterId: character.id,
              campaignId: campaign?.id ?? null,
              mayRoll: mayRoll && current,
              dice,
              canSetDice: !inCampaign && !!viewer?.owner,
            }
          : null,
      );
    });
    this.rolls.setDice = (dice) => this.setDice(dice);
    // what an offline roll is built from: the sheet at its current level, under the character's name
    effect(() => {
      const character = this.shownCharacter();
      const sheet = this.shownSheet();
      const current = !!sheet && sheet.level === character?.current_level;
      this.rolls.offlineSheet.set(character && sheet && current ? { sheet, name: character.name } : null);
    });
    effect(() => {
      const id = this.shownCharacter()?.id;
      if (id) untracked(() => this.rolls.loadOfflineRolls(id));
    });
    // where the side panel fits beside the sheet it pushes it over (and a roll opens it); narrower, it goes over it
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(([entry]) => {
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        this.panel.besideSheet.set(!!entry && entry.contentRect.width >= PANEL_BESIDE_REM * rem);
      });
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
    this.rolls.reloadSheet = () => this.sheet().reload();
    // the button clicked is gone with the swap: focus the panel's first control, or the strip's Expand
    afterRenderEffect(() => {
      const want = this.focusOnSwap();
      const target =
        want === 'strip'
          ? this.stripExpand()?.nativeElement
          : want === 'panel'
            ? this.sidePanel()?.nativeElement.querySelector<HTMLElement>('[role="tab"], button')
            : null;
      if (!target) return;
      target.focus();
      untracked(() => this.focusOnSwap.set(null));
    });
    pageMeta(() => {
      const character = this.shownCharacter();
      return {
        title: [character?.name ?? 'Character', 'Characters'],
        description: character ? `${character.name}'s character sheet.` : 'A character sheet.',
      };
    });
  }

  /** Views the sheet at another planned level; the current level drops the query param */
  onLevelSelected(level: number): void {
    const current = this.shownCharacter()?.current_level;
    this.router.navigate([], {
      queryParams: { level: level === current ? null : level },
      queryParamsHandling: 'merge',
    });
  }

  /** The tab goes in the URL in place of the last one, so Back still leaves the page */
  onTabSelected(index: number): void {
    const tab = this.tabs()[index];
    this.router.navigate([], {
      queryParams: { tab: index === 0 ? null : tab?.id },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Prepares or unprepares one spell (If-Match the shown version), then reloads the build and sheet */
  onSpellToggled(character: Character, { spellId, prepare }: { spellId: string; prepare: boolean }): void {
    this.savingSpell.set(true);
    this.spellError.set(null);
    const write = prepare
      ? this.api.prepareSpell(character.id, spellId, character.version)
      : this.api.unprepareSpell(character.id, spellId, character.version);
    write.subscribe({
      next: () => this.reloadAfterSpell(),
      error: (error: unknown) => {
        this.spellError.set(getErrorMessage(error));
        this.reloadAfterSpell();
      },
    });
  }

  /** After a spell, inventory, modifier, details write or a rest: the build, sheet and card again */
  protected reloadAfterSpell(): void {
    this.savingSpell.set(false);
    this.character().reload();
    this.sheet().reload();
    this.sheetPlay.reload();
  }

  /** The character's own Dice (no campaign): saved on its own, so a stale version doesn't refuse it */
  private setDice(dice: DndCampaignModels.Campaigns.DiceSetting): void {
    const character = this.shownCharacter();
    if (!character) return;
    this.api.patch(character.id, { play: { dice } }).subscribe({
      next: () => {
        this.character().reload();
        this.sheetPlay.reload();
      },
      error: (error: unknown) =>
        this.notifications.open({ message: getErrorMessage(error), state: 'error' }).subscribe(),
    });
  }
  /** An editor took themselves off: it may not be theirs to see now */
  onStoppedEditing(): void {
    this.router.navigate(['/', 'dnd', 'characters']);
  }

  onDeleteClicked(character: Character): void {
    this.confirm
      .ask({
        title: `Delete ${character.name}?`,
        message: 'Its tokens leave every table they are on.',
        confirm: 'Delete',
        danger: true,
      })
      .subscribe((yes) => {
        if (!yes) return;
        this.store.delete({ entity: character, onDeleted: () => this.router.navigate(['/', 'dnd', 'characters']) });
      });
  }
}
