import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { VttLayerView } from '@ttrpg-ui/shared/vtt/models';
import { VttPanelHandleDirective, VttPanelMoveComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Area = DndVttModels.Areas.VttAreaSchema;

interface LayerItem {
  area: Area;
  shown: boolean;
  description: string | null;
}

interface Layer {
  id: string;
  label: string;
  items: LayerItem[];
  /** every item shown; partly when some are */
  shown: boolean;
  partly: boolean;
}

/**
 * The map's layers as this viewer has them: a checkbox per kind of area and per area, for them only (who else sees
 * an area is the DM's switch). Also where the keyboard and screen readers read each area's name and description.
 */
@Component({
  selector: 'lib-dnd-vtt-layers-panel',
  imports: [
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    MatTooltipModule,
    VttPanelHandleDirective,
    VttPanelMoveComponent,
  ],
  templateUrl: './dnd-vtt-layers-panel.component.html',
  styleUrl: './dnd-vtt-layers-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttLayersPanelComponent {
  /** the scene's areas the viewer may see */
  readonly areas = input<readonly Area[]>([]);
  readonly view = input<VttLayerView>({ hidden: [], hiddenItems: [] });
  readonly gm = input(false);
  readonly viewChange = output<VttLayerView>();
  /** Shift + F10, the menu key or a right-click on an area: its menu, where it was opened (viewport pixels) */
  readonly areaMenu = output<{ areaId: string; client: { x: number; y: number } }>();
  readonly dismiss = output<void>();

  /** the kinds with something in them, in the kinds' order */
  protected readonly layers = computed<Layer[]>(() => {
    const { hidden, hiddenItems } = this.view();
    const kinds = Object.keys(DndVttModels.Areas.AREA_KINDS) as DndVttModels.Areas.DndAreaKind[];
    return kinds.flatMap((kind) => {
      const layerShown = !hidden.includes(kind);
      const items = this.areas()
        .filter((area) => area.kind === kind)
        .map((area) => ({
          area,
          shown: layerShown && !hiddenItems.includes(area.id),
          description: DndVttModels.Areas.areaDescription(area),
        }));
      if (!items.length) return [];
      const shownCount = items.filter((item) => item.shown).length;
      return [
        {
          id: kind,
          label: DndVttModels.Areas.AREA_KINDS[kind].label,
          items,
          shown: shownCount === items.length,
          partly: shownCount > 0 && shownCount < items.length,
        },
      ];
    });
  });

  protected onItemKey(event: KeyboardEvent, areaId: string): void {
    if (!((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu')) return;
    this.openMenu(event, areaId);
  }

  protected openMenu(event: Event, areaId: string): void {
    event.preventDefault();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const mouse = event instanceof MouseEvent && event.button === 2;
    this.areaMenu.emit({
      areaId,
      client: mouse ? { x: event.clientX, y: event.clientY } : { x: box.left, y: box.bottom },
    });
  }

  /** what DMs see that players don't: off, or not shown to them */
  protected dmNote(area: Area): string {
    if (!this.gm()) return '';
    if (!area.active) return 'Off';
    return area.shown ? '' : 'Hidden from players';
  }

  /** the whole layer: all its items shown, or none */
  protected onLayer(layer: Layer, shown: boolean): void {
    const { hidden, hiddenItems } = this.view();
    const ids = new Set(layer.items.map((item) => item.area.id));
    this.viewChange.emit({
      hidden: shown ? hidden.filter((id) => id !== layer.id) : [...hidden, layer.id],
      hiddenItems: hiddenItems.filter((id) => !ids.has(id)),
    });
  }

  /** One area. Shown while its layer is hidden, the layer comes back with only this one */
  protected onItem(layer: Layer, item: LayerItem, shown: boolean): void {
    const { hidden, hiddenItems } = this.view();
    if (shown && hidden.includes(layer.id)) {
      const others = layer.items.map((i) => i.area.id).filter((id) => id !== item.area.id);
      this.viewChange.emit({
        hidden: hidden.filter((id) => id !== layer.id),
        hiddenItems: [...hiddenItems.filter((id) => !others.includes(id) && id !== item.area.id), ...others],
      });
      return;
    }
    const rest = hiddenItems.filter((id) => id !== item.area.id);
    this.viewChange.emit({ hidden: [...hidden], hiddenItems: shown ? rest : [...rest, item.area.id] });
  }
}
