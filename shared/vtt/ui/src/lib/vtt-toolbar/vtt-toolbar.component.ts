import { LiveAnnouncer } from '@angular/cdk/a11y';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  TemplateRef,
  untracked,
} from '@angular/core';
import { MatBadgeModule } from '@angular/material/badge';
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
  /** a count on the button (the log's new messages); 0 or none: no badge */
  badge?: number;
}

@Component({
  selector: 'lib-vtt-toolbar',
  imports: [MatBadgeModule, MatButtonModule, MatIconModule, MatTooltipModule, NgTemplateOutlet],
  templateUrl: './vtt-toolbar.component.html',
  styleUrl: './vtt-toolbar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VttToolbarComponent {
  readonly tool = input<VttToolId>('select');
  readonly tools = input<readonly VttToolButton[]>(VTT_TOOL_BUTTONS);
  readonly toolChange = output<VttToolId>();
  /** More for the current tool (the measure tools), in a bar to the right of its button and next in Tab order */
  readonly flyout = input<TemplateRef<unknown> | null>(null);
  readonly zoom = output<VttZoom>();
  readonly panels = input<readonly VttPanelToggle[]>([]);
  readonly panelShownChange = output<{ id: string; shown: boolean }>();
  /** a panel is open anywhere on the page, the toolbar's or not: Close all panels shows */
  readonly closeAllShown = input(false);
  readonly panelsClose = output<void>();

  constructor() {
    // a tool picked from a key, a menu or the page, not only its button: say which, after the first
    const announcer = inject(LiveAnnouncer);
    let first = true;
    effect(() => {
      const id = this.tool();
      const label = untracked(this.tools).find((t) => t.id === id)?.label;
      if (first) {
        first = false;
        return;
      }
      if (label) void announcer.announce(`${label} tool`, 'polite');
    });
  }
}
