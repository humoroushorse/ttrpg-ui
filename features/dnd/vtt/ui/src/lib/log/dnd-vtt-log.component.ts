import { ChangeDetectionStrategy, Component, computed, inject, input, model, output, signal } from '@angular/core';
import { form, FormField, FormRoot, maxLength, required, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { VttPanelFrameComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import {
  DndCampaignLogFiltersComponent,
  DndCampaignLogListComponent,
  logFilterNote,
  type LogAddDie,
  type LogDamagePick,
  type LogDamageRoll,
} from '@ttrpg-ui/features/dnd/campaigns/ui';
import { applySuggestion, LogSuggestion, logSuggestions, readLogLine } from './log-commands';

type Member = DndCampaignModels.Campaigns.CampaignMember;
type Filter = DndCampaignModels.Log.LogFilter;

/** a character a player may speak as */
export interface DndLogSpeaker {
  id: string;
  name: string;
}

const WEEK_DAYS = 7;

/**
 * The table's log panel (docs/vtt/lld-dnd.md, "Campaign log"): the log, its filter and settings menus, and the box
 * that sends a message, a whisper to those picked in To, or a command (/r 1d20 + 5). Enter sends, Shift+Enter starts
 * a new line. A player with several characters picks who they speak as.
 */
@Component({
  selector: 'lib-dnd-vtt-log',
  imports: [
    VttPanelFrameComponent,
    DndCampaignLogFiltersComponent,
    DndCampaignLogListComponent,
    FormField,
    FormRoot,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    MatTooltipModule,
  ],
  templateUrl: './dnd-vtt-log.component.html',
  styleUrl: './dnd-vtt-log.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttLogComponent {
  private readonly confirm = inject(SharedConfirmService);

  /** oldest first */
  readonly entries = input<readonly DndCampaignModels.Log.CampaignLogEntry[]>([]);
  readonly deleted = input<readonly string[]>([]);
  readonly userId = input<string | null>(null);
  readonly members = input<readonly Member[]>([]);
  /** who a whisper may go to: everyone but the viewer, DMs first */
  readonly whisperTo = input<readonly Member[]>([]);
  readonly more = input(false);
  readonly loading = input(false);
  readonly dm = input(false);
  readonly filter = input<Filter>(DndCampaignModels.Log.LOG_FILTER_ALL);
  readonly rollShare = input<DndCampaignModels.Log.RollShare>('everyone');
  /** the viewer's own characters, when they may pick one to speak as (several) */
  readonly characters = input<readonly DndLogSpeaker[]>([]);
  /** null: under their own name */
  readonly speakingAs = input<string | null>(null);
  /** what's typed and not sent yet: the page keeps it, so it outlasts the panel (closed, docked, floated) */
  readonly draft = model('');
  /** done: whether it went through; the box keeps what was typed until it did */
  readonly send = output<{
    body: string;
    recipients: string[];
    characterId: string | null;
    done: (ok: boolean) => void;
  }>();
  readonly rollDice = output<{ expression: string; done: (ok: boolean) => void }>();
  readonly loadOlder = output<void>();
  readonly edit = output<{ id: string; body: string }>();
  readonly remove = output<string>();
  readonly filterChange = output<Filter>();
  readonly rollShareChange = output<DndCampaignModels.Log.RollShare>();
  readonly clear = output<DndCampaignModels.Log.CampaignLogClear>();
  readonly speakingAsChange = output<string | null>();
  readonly dismiss = output<void>();
  /** an attack card's grip last used, by character and attack; its Roll damage */
  readonly grips = input<Readonly<Record<string, DndCampaignModels.Log.RollGrip>>>({});
  readonly damageTypes = input<Readonly<Record<string, string>>>({});
  readonly rollDamage = output<LogDamageRoll>();
  readonly damagePicked = output<LogDamagePick>();
  readonly addDie = output<LogAddDie>();

  protected readonly shares = DndCampaignModels.Log.ROLL_SHARES;
  protected readonly note = computed(() => logFilterNote(this.filter()));

  /** a whisper's recipients; none: everyone */
  protected readonly recipients = signal<readonly string[]>([]);
  protected readonly toLabel = computed(() => {
    const picked = this.recipients();
    if (!picked.length) return 'To: Everyone';
    const names = picked.map((id) => this.members().find((m) => m.user_id === id)?.username ?? 'someone');
    return `To: ${names.join(', ')}`;
  });

  protected readonly messageForm = form(
    this.draft,
    (body) => {
      required(body);
      maxLength(body, 2000);
      validate(body, ({ value }) => {
        const line = readLogLine(value());
        return line.kind === 'error' ? { kind: 'command', message: line.error } : undefined;
      });
    },
    { submission: { action: async () => this.sendLine(), onInvalid: SharedFormSubmit.focusFirstInvalid } },
  );
  /** what fits where the viewer is typing; Escape hides them until the text changes */
  private readonly dismissedAt = signal<string | null>(null);
  protected readonly suggestions = computed(() => {
    const body = this.draft();
    return body === this.dismissedAt() ? { from: body.length, items: [] } : logSuggestions(body);
  });
  /** the suggestion Tab takes; Enter takes it only once the arrows picked one */
  protected readonly active = signal(0);
  private readonly arrowed = signal(false);
  protected readonly activeId = computed(() =>
    this.suggestions().items.length ? `dnd-vtt-log-suggestion-${this.active()}` : null,
  );

  protected readonly problem = computed(() => {
    const body = this.draft();
    if (!body.trim()) return 'Type a message, or /r 1d20 + 5';
    if (body.length > 2000) return 'At most 2,000 characters';
    const line = readLogLine(body);
    return line.kind === 'error' ? line.error : '';
  });

  protected picked(userId: string): boolean {
    return this.recipients().includes(userId);
  }

  protected togglePicked(userId: string, event: Event): void {
    event.stopPropagation();
    const now = this.recipients();
    this.recipients.set(now.includes(userId) ? now.filter((id) => id !== userId) : [...now, userId]);
  }

  protected toEveryone(): void {
    this.recipients.set([]);
  }

  /** a whisper's Reply: its sender and the rest it went to */
  protected replyTo(userIds: string[]): void {
    this.recipients.set(userIds);
  }

  /** Enter sends (or takes the picked suggestion); Shift+Enter is a new line; the arrows, Tab and Escape suggest */
  protected key(event: KeyboardEvent, element: HTMLFormElement): void {
    const items = this.suggestions().items;
    const at = Math.min(this.active(), items.length - 1);
    if (items.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.active.set((at + step + items.length) % items.length);
      this.arrowed.set(true);
      return;
    }
    if (items.length && (event.key === 'Tab' || (event.key === 'Enter' && this.arrowed())) && !event.shiftKey) {
      event.preventDefault();
      this.take(items[at]);
      return;
    }
    if (items.length && event.key === 'Escape') {
      event.preventDefault();
      this.dismissedAt.set(this.draft());
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      element.requestSubmit();
    }
  }

  protected take(item: LogSuggestion): void {
    this.draft.set(applySuggestion(this.draft(), this.suggestions(), item));
    this.active.set(0);
    this.arrowed.set(false);
  }

  private sendLine(): void {
    const sent = this.draft();
    const line = readLogLine(sent);
    if (line.kind === 'error') return;
    // cleared once it went through, and only if nothing new was typed meanwhile
    const done = (ok: boolean) => {
      if (!ok || this.draft() !== sent) return;
      this.draft.set('');
      this.messageForm().reset();
    };
    if (line.kind === 'roll') this.rollDice.emit({ expression: line.expression, done });
    else this.send.emit({ body: line.body, recipients: [...this.recipients()], characterId: this.speakingAs(), done });
  }

  protected askClear(what: 'everything' | 'filtered' | 'old'): void {
    const filter = this.filter();
    const asks = {
      everything: { title: 'Clear the whole log?', clear: {} },
      filtered: {
        title: `Clear what's shown (${(this.note() ?? '').replace(/^Showing /, '')})?`,
        clear: { kinds: [...filter.kinds], campaign_only: filter.campaignOnly },
      },
      old: { title: 'Clear entries older than a week?', clear: { older_than_days: WEEK_DAYS } },
    }[what];
    this.confirm
      .ask({
        title: asks.title,
        message: "It goes for everyone, whispers you can't see included. It can't be undone.",
        confirm: 'Clear',
        danger: true,
      })
      .subscribe((yes) => {
        if (yes) this.clear.emit(asks.clear);
      });
  }
}
