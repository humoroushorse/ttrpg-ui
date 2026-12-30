import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { form, FormField, FormRoot, maxLength, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedDatePipe } from '@ttrpg-ui/shared/date/util';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { logEntryElementId, logEntryViews, LogEntryView, replyTo } from './log-entry-view';
import { DndCampaignLogRollComponent, type LogDamagePicks } from './campaign-log-roll.component';

type Entry = DndCampaignModels.Log.CampaignLogEntry;
type Grip = DndCampaignModels.Log.RollGrip;

export interface LogDamagePick {
  grip: Grip;
  damageType?: string;
  key: string;
}
export interface LogDamageRoll extends LogDamagePick {
  entryId: string;
  attackName: string;
}
/** one of a roll's offered dice, added after the roll */
export interface LogAddDie {
  entryId: string;
  characterId: string;
  key: string;
}
export function logAddDie(view: LogEntryView, key: string): LogAddDie | null {
  const characterId = view.entry.payload.sheet?.character_id;
  return characterId ? { entryId: view.entry.id, characterId, key } : null;
}
/** this close to the top, the next older page loads; this close to the bottom counts as at the bottom */
const NEAR_TOP_REM = 4;
const NEAR_BOTTOM_REM = 3;

/**
 * The campaign log as a conversation, newest at the bottom: chat as bubbles (the viewer's on the right), rolls as
 * cards with the total large and a natural 20 or 1 called out, and the rest as one-line notes. It stays at the
 * bottom as entries come unless the viewer scrolled up, then offers New entries; scrolling up loads older ones. A
 * message's menu edits it in place, deletes it (asked first) or replies to a whisper.
 */
@Component({
  selector: 'lib-dnd-campaign-log-list',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    SharedDatePipe,
    DndCampaignLogRollComponent,
  ],
  providers: [SharedDatePipe],
  templateUrl: './campaign-log-list.component.html',
  styleUrl: './campaign-log-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndCampaignLogListComponent {
  private readonly confirm = inject(SharedConfirmService);
  private readonly dates = inject(SharedDatePipe);

  /** oldest first */
  readonly entries = input<readonly Entry[]>([]);
  readonly deleted = input<readonly string[]>([]);
  readonly userId = input<string | null>(null);
  readonly members = input<readonly DndCampaignModels.Campaigns.CampaignMember[]>([]);
  /** older entries to load */
  readonly more = input(false);
  readonly loading = input(false);
  /** deletes anyone's messages */
  readonly dm = input(false);
  readonly emptyText = input('Nothing in the log yet.');
  /** a whisper's Reply: only where there's a box to reply in */
  readonly replies = input(true);
  readonly loadOlder = output<void>();
  readonly edit = output<{ id: string; body: string }>();
  readonly remove = output<string>();
  /** who a reply to a whisper goes to */
  readonly reply = output<string[]>();
  /** the grip last used, by character and attack (LogDamageView.key) */
  readonly grips = input<Readonly<Record<string, Grip>>>({});
  /** the damage type last picked per attack (True Strike: radiant) */
  readonly damageTypes = input<Readonly<Record<string, string>>>({});
  readonly rollDamage = output<LogDamageRoll>();
  readonly damagePicked = output<LogDamagePick>();
  readonly addDie = output<LogAddDie>();

  protected readonly entryElementId = logEntryElementId;

  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  protected readonly views = computed(() =>
    logEntryViews(this.entries(), {
      deleted: this.deleted(),
      viewerId: this.userId(),
      members: this.members(),
      dm: this.dm(),
      replies: this.replies(),
      // a day in the viewer's time zone, to start each day's entries with its date
      dayOf: (iso) => this.dates.transform(iso, 'yyyy-MM-dd') ?? '',
    }),
  );
  /** the rolls whose breakdown is open */
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  /** the viewer scrolled up from the bottom */
  protected readonly away = signal(false);
  /** entries came while away */
  protected readonly unseen = signal(false);

  protected readonly editing = signal<string | null>(null);
  protected readonly editModel = signal({ body: '' });
  protected readonly editForm = form(
    this.editModel,
    (fields) => {
      required(fields.body);
      maxLength(fields.body, 2000);
    },
    { submission: { action: async () => this.saveEdit(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );

  // what the list held at the last render: an older page came in above, or a new entry below
  private firstId: string | null = null;
  private lastId: string | null = null;
  private height = 0;

  constructor() {
    afterRenderEffect(() => {
      const views = this.views();
      const element = this.scroller().nativeElement;
      const first = views[0]?.entry.id ?? null;
      const last = views.at(-1)?.entry.id ?? null;
      untracked(() => {
        const olderCame = this.firstId !== null && first !== this.firstId && last === this.lastId;
        const newerCame = last !== this.lastId;
        if (olderCame) element.scrollTop += element.scrollHeight - this.height;
        else if (newerCame && this.away() && this.lastId !== null) this.unseen.set(true);
        else if (newerCame) element.scrollTop = element.scrollHeight;
        this.firstId = first;
        this.lastId = last;
        this.height = element.scrollHeight;
      });
    });
  }

  protected scrolled(): void {
    const element = this.scroller().nativeElement;
    const rem = parseFloat(getComputedStyle(element).fontSize) || 16;
    const away = element.scrollHeight - element.scrollTop - element.clientHeight > NEAR_BOTTOM_REM * rem;
    this.away.set(away);
    if (!away) this.unseen.set(false);
    if (element.scrollTop < NEAR_TOP_REM * rem && this.more() && !this.loading()) this.loadOlder.emit();
  }

  protected toNewest(): void {
    const element = this.scroller().nativeElement;
    element.scrollTop = element.scrollHeight;
    this.away.set(false);
    this.unseen.set(false);
  }

  protected onRollDamage(view: LogEntryView, picks: LogDamagePicks): void {
    if (view.damage)
      this.rollDamage.emit({ entryId: view.entry.id, attackName: view.damage.attack, ...picks, key: view.damage.key });
  }
  protected onDamagePicked(view: LogEntryView, picks: LogDamagePicks): void {
    if (view.damage) this.damagePicked.emit({ ...picks, key: view.damage.key });
  }
  protected onAddDie(view: LogEntryView, key: string): void {
    const add = logAddDie(view, key);
    if (add) this.addDie.emit(add);
  }

  /** lit up until its animation ends */
  protected readonly shownId = signal<string | null>(null);

  /** an entry this list has: in view and focused, so it's read out; one older than the list's pages isn't */
  protected showEntry(entryId: string): void {
    const element = this.scroller().nativeElement.querySelector<HTMLElement>(`#${logEntryElementId(entryId)}`);
    element?.scrollIntoView({ block: 'nearest' });
    element?.focus();
    if (element) this.shownId.set(entryId);
  }
  /** its own animation, not one of its buttons' */
  protected onShownEnd(event: AnimationEvent): void {
    if (event.target === event.currentTarget) this.shownId.set(null);
  }

  protected toggleBreakdown(id: string): void {
    const open = new Set(this.expanded());
    if (!open.delete(id)) open.add(id);
    this.expanded.set(open);
  }

  protected startEdit(view: LogEntryView): void {
    this.editModel.set({ body: view.entry.body });
    this.editForm().reset();
    this.editing.set(view.entry.id);
  }

  /** Enter saves; Shift+Enter is a new line */
  protected enter(event: Event, element: HTMLFormElement): void {
    if ((event as KeyboardEvent).shiftKey) return;
    event.preventDefault();
    element.requestSubmit();
  }

  protected cancelEdit(): void {
    this.editing.set(null);
  }

  private saveEdit(): void {
    const id = this.editing();
    const body = this.editModel().body.trim();
    if (!id || !body) return;
    this.edit.emit({ id, body });
    this.editing.set(null);
  }

  protected askRemove(view: LogEntryView): void {
    this.confirm
      .ask({
        title: 'Delete this message?',
        message: 'It goes for everyone who could see it, and nothing of it is kept.',
        confirm: 'Delete',
        danger: true,
      })
      .subscribe((yes) => {
        if (yes) this.remove.emit(view.entry.id);
      });
  }

  protected replyToWhisper(view: LogEntryView): void {
    this.reply.emit(replyTo(view.entry, this.userId()));
  }
}
