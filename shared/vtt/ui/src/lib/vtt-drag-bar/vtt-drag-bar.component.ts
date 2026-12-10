import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { VttDragPath } from '@ttrpg-ui/shared/vtt/models';

const PATHS: readonly { value: VttDragPath; label: string; icon: string }[] = [
  { value: 'straight', label: "Drag straight, what's in the way in red", icon: 'trending_flat' },
  { value: 'smart', label: "Drag along the shortest way round what's in the way", icon: 'route' },
];

/** The Select tool's flyout: how a dragged token's path is drawn. The drop moves it to where it's let go either way */
@Component({
  selector: 'lib-vtt-drag-bar',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './vtt-drag-bar.component.html',
  styleUrl: './vtt-drag-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VttDragBarComponent {
  readonly path = input.required<VttDragPath>();
  readonly pathChange = output<VttDragPath>();
  protected readonly paths = PATHS;
}
