import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { VttToken } from '@ttrpg-ui/shared/vtt/models';
import { VttPanelHandleDirective, VttPanelMoveComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Token = VttToken<DndVttModels.Vtt.DndTokenData>;

/** Which way the selection joins the fight: rolled now (normal, advantage, disadvantage), or later */
export interface DndVttJoinChoice {
  roll: boolean;
  mode: DndVttModels.Vtt.DndRollMode;
}

/**
 * Several tokens selected (a box, Shift or Cmd with a click, Space in the token list), in the frame's
 * place: who they are and what can be done to them together. Each action says how many it covers; the
 * page acts on those it may.
 */
@Component({
  selector: 'lib-dnd-vtt-selection-bar',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    VttPanelHandleDirective,
    VttPanelMoveComponent,
  ],
  templateUrl: './dnd-vtt-selection-bar.component.html',
  styleUrl: './dnd-vtt-selection-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttSelectionBarComponent {
  readonly tokens = input.required<readonly Token[]>();
  readonly gm = input(false);
  readonly busy = input(false);
  /** how many of them the viewer may remove (DMs any; players their summons, when the table allows) */
  readonly removable = input(0);
  /** how many may join the fight, while there is one */
  readonly joinable = input(0);
  readonly canAddStatus = input(false);

  readonly remove = output<void>();
  readonly addStatus = output<void>();
  readonly join = output<DndVttJoinChoice>();
  /** DMs: shown to everyone, or hidden from the players (each as far as it may be) */
  readonly hide = output<boolean>();
  readonly dismiss = output<void>();

  protected readonly names = computed(() => this.tokens().map((token) => token.name || 'Unnamed'));
  protected readonly removeLabel = computed(() => {
    const count = this.removable();
    const all = count === this.tokens().length;
    const verb = this.gm() ? 'Remove' : 'Dismiss';
    return all ? `${verb} ${count}` : `${verb} ${count} of ${this.tokens().length}`;
  });
  protected readonly joinLabel = computed(() => {
    const count = this.joinable();
    return count === this.tokens().length ? 'Add to initiative' : `Add ${count} to initiative`;
  });
}
