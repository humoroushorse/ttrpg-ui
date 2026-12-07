import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { VttPanelHandleDirective, VttPanelMoveComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { deadlineText } from '../combat';
import { DndVttSwatchComponent } from '../swatch/dnd-vtt-swatch.component';
import { canEditPlay, canRemoveEffect, effectSections, playHealth, playTarget } from '../play';

type Effect = DndVttModels.Vtt.VttEffectSchema;
type Target = DndVttModels.Vtt.DndPlayTarget;

/**
 * A token's statuses, opened from its frame: every one the viewer sees, by kind, with who it's from, how
 * long it lasts, who sees it, and Remove. Adding one is a dialog (DndVttAddEffectService), opened from
 * the frame, this panel's Add status, or the token's right-click menu. Clear all removes every one the
 * viewer may remove.
 */
@Component({
  selector: 'lib-dnd-vtt-status-panel',
  imports: [
    DndVttSwatchComponent,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    VttPanelHandleDirective,
    VttPanelMoveComponent,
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
  protected readonly sections = computed(() => effectSections(playHealth(this.token(), this.card())?.effects ?? []));
  /** who the viewer can name as a caster: a DM any character, a player their own */
  protected readonly casters = computed(() =>
    (this.gm() ? this.characters() : this.mine()).map((c) => ({ id: c.id, name: c.name })),
  );
  private readonly mineIds = computed(() => new Set(this.mine().map((c) => c.id)));

  protected readonly removable = computed(() =>
    this.sections().flatMap((s) => s.effects.filter((e) => this.canRemove(e))),
  );

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly confirm = inject(SharedConfirmService);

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

  protected onRemove(effect: Effect): void {
    this.effectRemove.emit({ target: this.target(), effectId: effect.id });
  }

  protected onClearAll(): void {
    const effects = this.removable();
    const kept = this.sections().reduce((count, s) => count + s.effects.length, 0) - effects.length;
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
        // Clear all goes with them, and the dialog would give focus back to it
        setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('section')?.focus());
      });
  }
}
