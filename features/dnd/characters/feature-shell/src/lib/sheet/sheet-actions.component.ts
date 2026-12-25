import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet, TitleCasePipe } from '@angular/common';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndCatalogHtmlComponent } from '@ttrpg-ui/features/dnd/catalog/ui';
import { getErrorMessage } from '@ttrpg-ui/shared/store/util';
import { DndCharacterApiService } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndRarityMarkComponent } from '@ttrpg-ui/features/dnd/characters/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndSheetAttacksComponent } from './sheet-attacks.component';
import { DndSheetDensity } from './sheet-layout';
import { DndSheetPlay } from './sheet-play';
import { DndSheetRolls } from './sheet-rolls';
import { chargesLine, DndSheetFilter, limitedLine, restLine, sheetSections } from '@ttrpg-ui/features/dnd/sheet/ui';

type Action = DndVttModels.Spells.VttActionEntrySchema;
type LimitedUse = DndVttModels.Spells.VttLimitedUseSchema;

/** Pips for a use with this many or fewer; more (or points) show as a count */
const MAX_PIPS = 10;

const FILTERS: { value: DndSheetFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'attack', label: 'Attack' },
  { value: 'action', label: 'Action' },
  { value: 'bonus_action', label: 'Bonus action' },
  { value: 'reaction', label: 'Reaction' },
  { value: 'other', label: 'Other' },
  { value: 'limited', label: 'Limited use' },
];

/**
 * The sheet's Actions tab (docs/vtt/lld-dnd.md, "The sheet's Actions tab and limited uses"): its attacks, then what
 * it can do by what it takes (the standard actions in a line; features, feats and items), and its limited uses,
 * narrowed by the tags at the top. Its editors spend and get back uses (its play state: in a campaign its table's)
 * and an item's charges (its inventory)
 */
@Component({
  selector: 'lib-dnd-sheet-actions',
  imports: [
    DndCatalogHtmlComponent,
    DndRarityMarkComponent,
    DndSheetAttacksComponent,
    MatButtonModule,
    MatButtonToggleModule,
    MatChipsModule,
    MatFormFieldModule,
    MatSelectModule,
    MatIconModule,
    MatTooltipModule,
    NgTemplateOutlet,
    TitleCasePipe,
  ],
  templateUrl: './sheet-actions.component.html',
  styleUrl: './sheet-actions.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndSheetActionsComponent {
  readonly character = input.required<DndCharacterModels.Characters.CharacterDetail>();
  readonly sheet = input.required<DndCharacterModels.Sheet.CharacterSheet>();
  readonly canEdit = input(false);

  /** an item's charges changed: the page reads the character again */
  readonly changed = output<void>();

  private readonly api = inject(DndCharacterApiService);
  private readonly play = inject(DndSheetPlay);
  private readonly rolls = inject(DndSheetRolls);
  private readonly notifications = inject(SharedNotificationService);
  private readonly announcer = inject(LiveAnnouncer);

  protected readonly filters = FILTERS;
  protected readonly filter = signal<DndSheetFilter>('all');
  protected readonly busy = signal(false);
  protected readonly density = inject(DndSheetDensity);
  protected readonly compact = computed(() => this.density.of('actions') === 'compact');
  /** the standard actions whose rules text is open */
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly limitedLine = limitedLine;
  protected readonly chargesLine = chargesLine;

  /** read again with the sheet (a rest, a level, an item) */
  protected readonly lists = rxResource({
    params: () => ({ id: this.character().id, sheet: this.sheet() }),
    stream: ({ params }) => this.api.getActions(params.id),
  });

  private readonly value = computed(() => (this.lists.hasValue() ? this.lists.value() : undefined));
  protected readonly limitedUses = computed(() => this.value()?.limited_uses ?? []);
  protected readonly sections = computed(() => sheetSections(this.value()?.actions ?? [], this.filter()));
  protected readonly shows = (what: DndSheetFilter) => this.filter() === 'all' || this.filter() === what;
  /** by its editors, campaign or not */
  protected readonly canSpend = computed(() => this.canEdit());

  constructor() {
    // after a change to its play (a use spent, Undo by the hit points): the lists again, kept on screen meanwhile
    let seen = untracked(this.rolls.changed);
    effect(() => {
      const changed = this.rolls.changed();
      if (changed === seen) return;
      seen = changed;
      untracked(() => this.lists.reload());
    });
  }
  protected onFilter(value: DndSheetFilter | undefined): void {
    // the selected tag clicked again clears the listbox: back to All
    this.filter.set(value ?? 'all');
  }

  protected toggle(key: string): void {
    this.expanded.update((open) => {
      const next = new Set(open);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  protected limitedOf(entry: Action): LimitedUse | undefined {
    return entry.limited_key ? this.limitedUses().find((u) => u.key === entry.limited_key) : undefined;
  }

  protected pips(use: LimitedUse): boolean[] | null {
    if (use.pool || use.max > MAX_PIPS) return null;
    return Array.from({ length: use.max }, (_, i) => i < use.used);
  }

  /** "Barbarian · One back on a short rest, all on a long rest" */
  protected useLine(use: LimitedUse): string {
    return [use.source ?? '', restLine(use)].filter(Boolean).join(' · ');
  }

  protected standardLine(standard: Action[]): string {
    return standard.map((a) => a.name).join(', ');
  }

  protected entryLine(entry: Action): string {
    return [entry.detail ?? '', entry.source ?? ''].filter(Boolean).join(' · ');
  }

  /** "Spend a Rage", "Spend a point of Focus Points" */
  protected spendLabel(use: LimitedUse, spend: boolean): string {
    const what = use.pool ? `a point of ${use.name}` : `a ${use.name}`;
    return spend ? `Spend ${what}` : `Get ${what} back`;
  }

  /** the lists, the card and the strip's situation are read again after it (DndSheetRolls.changed); Undo sets it back */
  protected setUse(use: LimitedUse, used: number): void {
    if (this.busy() || used < 0 || used > use.max) return;
    this.busy.set(true);
    const characterId = this.character().id;
    const setTo = (count: number) =>
      ({ type: 'use.set', character_id: characterId, use_key: use.key, used: count }) as const;
    this.play.command(setTo(used), { what: use.name, reverse: setTo(use.used) }).subscribe({
      next: () => {
        this.busy.set(false);
        this.announcer.announce(`${use.name}: ${limitedLine({ ...use, used })}`, 'polite');
      },
      error: (error: unknown) => {
        this.busy.set(false);
        const why = getErrorMessage(error);
        this.notifications.open({ message: `That didn't go through: ${why}`, state: 'error' }).subscribe();
        this.lists.reload();
      },
    });
  }

  protected setCharges(entry: Action, used: number): void {
    const item = entry.item;
    const max = item?.charges_max ?? 0;
    if (!item || this.busy() || used < 0 || used > max) return;
    this.busy.set(true);
    const character = this.character();
    this.api.updateItem(character.id, item.character_item_id, { charges_used: used }, character.version).subscribe({
      next: () => {
        this.busy.set(false);
        this.announcer.announce(`${entry.name}: ${chargesLine({ ...item, charges_used: used })}`, 'polite');
        this.changed.emit();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.notifications.open({ message: getErrorMessage(error), state: 'error' }).subscribe();
        this.changed.emit();
      },
    });
  }
}
