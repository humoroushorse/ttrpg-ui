import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { VttPanelHandleDirective, VttPanelMoveComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndMonsterStatBlockComponent } from '@ttrpg-ui/features/dnd/monsters/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

/**
 * A monster's stat block in a movable panel, for the DMs: opened from DM tools' Monsters tab, a monster
 * token's frame, its right-click menu, or Option-click.
 */
@Component({
  selector: 'lib-dnd-vtt-stat-block',
  imports: [
    DndMonsterStatBlockComponent,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    VttPanelHandleDirective,
    VttPanelMoveComponent,
  ],
  templateUrl: './dnd-vtt-stat-block.component.html',
  styleUrl: './dnd-vtt-stat-block.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttStatBlockComponent {
  /** null while it loads */
  readonly monster = input<DndVttModels.Monster.DndMonster | null>(null);
  readonly dismiss = output<void>();

  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly injector = inject(Injector);

  constructor() {
    // a new monster to read: its name gets focus, so a screen reader starts there
    let shown: string | null = null;
    effect(() => {
      const id = this.monster()?.id ?? null;
      untracked(() => {
        if (id && id !== shown) {
          afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
        }
        shown = id;
      });
    });
  }
}
