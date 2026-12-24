import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { VttPanelFrameComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { deadlineText } from '../combat';
import { DndVttSwatchComponent } from '../swatch/dnd-vtt-swatch.component';
import { canEditPlay, canRemoveEffect, playHealth, playTarget, statusSections } from '../play';
import { SharedDatePipe } from '@ttrpg-ui/shared/date/util';

type Effect = DndVttModels.Vtt.VttEffectSchema;
type Status = DndVttModels.Effects.EffectGroup;
type Target = DndVttModels.Vtt.DndPlayTarget;

/**
 * A token's statuses, opened from its frame: every one the viewer sees, by kind, with who it's from, how
 * long it lasts, who sees it, and Remove. The same status from several sources is one row listing each,
 * each removed on its own. Adding one is a dialog (DndVttAddEffectService), opened from
 * the frame, this panel's Add status, or the token's right-click menu. Clear all removes every one the
 * viewer may remove.
 */
@Component({
  providers: [SharedDatePipe],
  selector: 'lib-dnd-vtt-status-panel',
  imports: [
    VttPanelFrameComponent,
    DndVttSwatchComponent,
    NgTemplateOutlet,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
  ],
  templateUrl: './dnd-vtt-status-panel.component.html',
  styleUrl: './dnd-vtt-status-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttStatusPanelComponent {
  readonly token = input.required<VttToken<DndVttModels.Vtt.DndTokenData>>();
  readonly gm = input(false);
  readonly busy = input(false);
  /** the selected character's details, once loaded */
  readonly card = input<DndVttModels.Vtt.VttCharacterCardSchema | null>(null);
  readonly userId = input<string | null>(null);
  /** the campaign's characters, and the viewer's own (who they can name as a caster) */
  readonly characters = input<readonly DndCampaignModels.Campaigns.CampaignCharacter[]>([]);
  readonly mine = input<readonly DndCampaignModels.Campaigns.CampaignCharacter[]>([]);
  readonly encounter = input<DndVttModels.Vtt.VttEncounterSchema | null>(null);
  /** for the names of whose turn an effect ends on */
  readonly tokens = input<ReadonlyMap<string, VttToken<DndVttModels.Vtt.DndTokenData>>>(new Map());

  /** open the add-status dialog for this token */
  readonly add = output<void>();
  readonly effectRemove = output<{ target: Target; effectId: string }>();
  readonly effectsClear = output<{ target: Target; effects: Effect[] }>();
  readonly dismiss = output<void>();

  private readonly target = computed(() => playTarget(this.token()));
  protected readonly canEdit = computed(() => canEditPlay(this.token(), this.gm(), this.card()));
  protected readonly sections = computed(() => statusSections(playHealth(this.token(), this.card())?.effects ?? []));
  /** who the viewer can name as a caster: a DM any character, a player their own */
  protected readonly casters = computed(() =>
    (this.gm() ? this.characters() : this.mine()).map((c) => ({ id: c.id, name: c.name })),
  );
  private readonly mineIds = computed(() => new Set(this.mine().map((c) => c.id)));

  protected readonly removable = computed(() =>
    this.sections().flatMap((section) => section.statuses.flatMap((s) => s.effects.filter((e) => this.canRemove(e)))),
  );

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly confirm = inject(SharedConfirmService);
  private readonly dates = inject(SharedDatePipe);

  /** the viewer can add one: on what they play, or casting it on something they can see */
  protected readonly canAdd = computed(() => this.canEdit() || this.casters().length > 0);

  protected sourceName(id: string | undefined): string | null {
    if (!id) return null;
    return this.characters().find((c) => c.id === id)?.name ?? null;
  }

  protected deadlineText(deadline: DndVttModels.Vtt.VttEffectDeadlineSchema): string | null {
    return deadlineText(deadline, this.encounter(), this.tokens());
  }

  protected canRemove(effect: Effect): boolean {
    return canRemoveEffect(effect, this.canEdit(), this.userId(), this.mineIds());
  }

  /** "Remove Poisoned", or for one of several sources "Remove Poisoned from Ezmerelda" ("..., source 2") */
  protected removeLabel(status: Status, effect: Effect, index: number): string {
    const name = status.first.name;
    if (status.effects.length === 1) return `Remove ${name}`;
    const from = this.sourceName(effect.source_character_id);
    return from ? `Remove ${name} from ${from}` : `Remove ${name}, source ${index + 1}`;
  }

  /** a source's line: its caster, or when it has none, when it was added */
  protected sourceLabel(effect: Effect): string {
    const from = this.sourceName(effect.source_character_id);
    if (from) return `From ${from}`;
    const added = new Date(effect.added_at);
    if (Number.isNaN(added.getTime())) return 'No caster';
    return `No caster, added ${this.dates.transform(added, 'shortTime')}`;
  }

  /** the sources of a status the viewer may remove */
  protected removableIn(status: Status): Effect[] {
    return status.effects.filter((e) => this.canRemove(e));
  }

  /** "Remove all 4 Invisible", or "Remove the 3 Invisible you can" */
  protected removeAllLabel(status: Status, removable: number): string {
    const name = status.first.name;
    return removable === status.effects.length
      ? `Remove all ${removable} ${name}`
      : `Remove the ${removable} ${name} you can`;
  }

  /** every source of one status the viewer may remove, as Clear all does for every status */
  protected onRemoveAll(effects: Effect[]): void {
    this.effectsClear.emit({ target: this.target(), effects });
    // the button goes with the status: the panel keeps the focus
    this.focusPanel();
  }

  private focusPanel(): void {
    this.host.nativeElement.querySelector<HTMLElement>('section')?.focus();
  }

  protected onRemove(effect: Effect): void {
    this.effectRemove.emit({ target: this.target(), effectId: effect.id });
  }

  protected onClearAll(): void {
    const effects = this.removable();
    const shown = this.sections().flatMap((section) => section.statuses.flatMap((s) => s.effects)).length;
    const kept = shown - effects.length;
    const name = this.token().name || 'this token';
    this.confirm
      .ask({
        title: `Clear the statuses on ${name}?`,
        message: kept
          ? `Removes the ${effects.length} you can remove. ${kept} more stay, for whoever added them to remove.`
          : `Removes all ${effects.length}.`,
        confirm: 'Clear all',
        danger: true,
      })
      .subscribe((yes) => {
        if (!yes) return;
        this.effectsClear.emit({ target: this.target(), effects });
        // Clear all goes with them; the dialog has given focus back to it before afterClosed
        this.focusPanel();
      });
  }
}
