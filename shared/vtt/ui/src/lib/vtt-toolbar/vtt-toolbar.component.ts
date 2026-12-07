import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { VttToolId } from '@ttrpg-ui/shared/vtt/models';

export interface VttToolButton {
  id: VttToolId;
  label: string;
  /** a Material icon name */
  icon: string;
}

/** The built-in tools' buttons; a game appends its own (with tools from VTT_TOOLS) */
export const VTT_TOOL_BUTTONS: readonly VttToolButton[] = [
  { id: 'select', label: 'Select and move', icon: 'near_me' },
  { id: 'measure', label: 'Measure', icon: 'straighten' },
  { id: 'ping', label: 'Ping', icon: 'my_location' },
  { id: 'pan', label: 'Pan', icon: 'pan_tool' },
];

export type VttZoom = 'in' | 'out' | 'fit';

/** A panel the game lets the viewer show or hide from the toolbar's last section */
export interface VttPanelToggle {
  id: string;
  label: string;
  /** a Material icon name */
  icon: string;
  shown: boolean;
}

@Component({
  selector: 'lib-vtt-toolbar',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './vtt-toolbar.component.html',
  styleUrl: './vtt-toolbar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VttToolbarComponent {
  readonly tool = input<VttToolId>('select');
  readonly tools = input<readonly VttToolButton[]>(VTT_TOOL_BUTTONS);
  readonly toolChange = output<VttToolId>();
  readonly zoom = output<VttZoom>();
  readonly panels = input<readonly VttPanelToggle[]>([]);
  readonly panelShownChange = output<{ id: string; shown: boolean }>();
}
