import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { VttLayerView } from '@ttrpg-ui/shared/vtt/models';
import { VttPanelHandleDirective, VttPanelMoveComponent } from '@ttrpg-ui/shared/vtt/ui';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Area = DndVttModels.Areas.VttAreaSchema;

/** A scene link as Layers lists it: its end's description, and for DMs where it leads */
export interface DndVttLayerLink {
  id: string;
  name: string;
  description: string | null;
  /** DMs: "Hidden from players", "Unfinished" */
  note: string;
}

/** The scene links' layer, after the areas' kinds */
export const LINKS_LAYER = 'links';

interface LayerItem {
  id: string;
  name: string;
  shown: boolean;
  description: string | null;
  /** what DMs see that players don't */
  note: string;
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
 * The map's layers as this viewer has them: a checkbox per kind of area and per area, and the scene links', for them
 * only (who else sees one is the DM's choice). Also where the keyboard and screen readers read each one's name and
 * description, and open its menu.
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
  /** the scene's links the viewer may see */
  readonly links = input<readonly DndVttLayerLink[]>([]);
  readonly view = input<VttLayerView>({ hidden: [], hiddenItems: [] });
  readonly gm = input(false);
  readonly viewChange = output<VttLayerView>();
  /** Shift + F10, the menu key or a right-click on an area or link: its menu, where it was opened (viewport pixels) */
  readonly itemMenu = output<{ itemId: string; client: { x: number; y: number } }>();
  readonly dismiss = output<void>();

  /** the kinds with something in them, in the kinds' order, then the scene links */
  protected readonly layers = computed<Layer[]>(() => {
    const kinds = Object.keys(DndVttModels.Areas.AREA_KINDS) as DndVttModels.Areas.DndAreaKind[];
    const areaLayers = kinds.map((kind) =>
      this.layer(
        kind,
        DndVttModels.Areas.AREA_KINDS[kind].label,
        this.areas()
          .filter((area) => area.kind === kind)
          .map((area) => ({
            id: area.id,
            name: area.name,
            description: DndVttModels.Areas.areaDescription(area),
            note: this.dmNote(area),
          })),
      ),
    );
    return [...areaLayers, this.layer(LINKS_LAYER, 'Scene links', this.links())].filter((layer) => layer.items.length);
  });

  protected onItemKey(event: KeyboardEvent, itemId: string): void {
    if (!((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu')) return;
    this.openMenu(event, itemId);
  }

  protected openMenu(event: Event, itemId: string): void {
    event.preventDefault();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const mouse = event instanceof MouseEvent && event.button === 2;
    this.itemMenu.emit({
      itemId,
      client: mouse ? { x: event.clientX, y: event.clientY } : { x: box.left, y: box.bottom },
    });
  }

  /** what DMs see that players don't: off, or not shown to them */
  private dmNote(area: Area): string {
    if (!this.gm()) return '';
    if (!area.active) return 'Off';
    return area.shown ? '' : 'Hidden from players';
  }

  private layer(id: string, label: string, items: readonly Omit<LayerItem, 'shown'>[]): Layer {
    const { hidden, hiddenItems } = this.view();
    const layerShown = !hidden.includes(id);
    const shownItems = items.map((item) => ({ ...item, shown: layerShown && !hiddenItems.includes(item.id) }));
    const shownCount = shownItems.filter((item) => item.shown).length;
    return {
      id,
      label,
      items: shownItems,
      shown: shownCount === items.length,
      partly: shownCount > 0 && shownCount < items.length,
    };
  }

  /** the whole layer: all its items shown, or none */
  protected onLayer(layer: Layer, shown: boolean): void {
    const { hidden, hiddenItems } = this.view();
    const ids = new Set(layer.items.map((item) => item.id));
    this.viewChange.emit({
      hidden: shown ? hidden.filter((id) => id !== layer.id) : [...hidden, layer.id],
      hiddenItems: hiddenItems.filter((id) => !ids.has(id)),
    });
  }

  /** One area. Shown while its layer is hidden, the layer comes back with only this one */
  protected onItem(layer: Layer, item: LayerItem, shown: boolean): void {
    const { hidden, hiddenItems } = this.view();
    if (shown && hidden.includes(layer.id)) {
      const others = layer.items.map((i) => i.id).filter((id) => id !== item.id);
      this.viewChange.emit({
        hidden: hidden.filter((id) => id !== layer.id),
        hiddenItems: [...hiddenItems.filter((id) => !others.includes(id) && id !== item.id), ...others],
      });
      return;
    }
    const rest = hiddenItems.filter((id) => id !== item.id);
    this.viewChange.emit({ hidden: [...hidden], hiddenItems: shown ? rest : [...rest, item.id] });
  }
}
