import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { VttGridDraft, VttRect, VttSize } from '@ttrpg-ui/shared/vtt/models';
import { VttGridFitMode, VttToolAction } from '@ttrpg-ui/shared/vtt/ui';
import { fitGridToArea, fitGridToBox, gridCellsFor, gridOnMap } from '@ttrpg-ui/shared/vtt/util';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';

/** The DM fitting the scene's grid to its map */
interface GridFit {
  draft: VttGridDraft;
  mode: VttGridFitMode;
  /** how many cells the box goes around */
  across: number;
  down: number;
}

/** The DM fitting the shown scene's grid to its map. Provided on the table page, after its store */
@Injectable()
export class TableGridFit {
  private readonly store = inject(DndVttTableStore);

  /** the map image's own size, once it loads */
  readonly mapSize = signal<VttSize | null>(null);
  readonly fitting = signal<GridFit | null>(null);
  /** while fitting, the grid covers the whole map, whatever its offset */
  readonly gridCover = computed(() => {
    const map = this.mapSize();
    return this.fitting() && map ? { x: 0, y: 0, width: map.width, height: map.height } : null;
  });
  /** what the canvas draws: the scene, or while fitting, the scene with the draft grid over the whole map */
  readonly canvasScene = computed(() => {
    const scene = this.store.scene();
    const fit = this.fitting();
    const map = this.mapSize();
    if (!scene || !fit || !map) return scene;
    // tokens keep their cells from the draft's origin, so they move with the grid as it's slid
    const cells = fit.draft.cells
      ? { widthCells: fit.draft.cells.x, heightCells: fit.draft.cells.y }
      : gridCellsFor(map, fit.draft);
    return { ...scene, cellPx: fit.draft.cellPx, gridOffset: fit.draft.gridOffset, ...cells };
  });

  constructor() {
    // another scene (opened, switched to, deleted) ends a fit in progress
    let fittedScene: string | null = null;
    effect(() => {
      const id = this.store.scene()?.id ?? null;
      untracked(() => {
        if (id !== fittedScene) this.end();
        fittedScene = id;
      });
    });
  }

  /** Starts fitting; false when it can't yet (no scene, or its map hasn't loaded) */
  start(): boolean {
    const scene = this.store.scene();
    if (!scene || !this.mapSize()) return false;
    this.fitting.set({
      draft: { cellPx: scene.cellPx, gridOffset: { ...scene.gridOffset } },
      mode: 'box',
      across: 3,
      down: 3,
    });
    this.store.setTool('grid-box');
    return true;
  }

  /** A box drawn or the grid slid on the map, while fitting */
  onToolAction(action: VttToolAction): void {
    const fit = this.fitting();
    if (!fit) return;
    if (action.name === 'grid.box' && fit.mode === 'area') {
      // the grid's whole area: a first guess at its squares from the cell size so far, typed over after
      const box = action.payload as VttRect;
      const across = Math.max(1, Math.round(box.width / fit.draft.cellPx));
      this.fitting.set({ ...fit, draft: fitGridToArea(box, across) });
    } else if (action.name === 'grid.box') {
      // the box sets the cell size and where the grid starts; then the grid is slid to sit on the map's
      this.fitting.set({ ...fit, draft: fitGridToBox(action.payload as VttRect, fit.across, fit.down), mode: 'move' });
      this.store.setTool('grid-move');
    } else if (action.name === 'grid.move') {
      this.fitting.set({ ...fit, draft: action.payload as VttGridDraft });
    }
  }

  setMode(mode: VttGridFitMode): void {
    const fit = this.fitting();
    if (!fit) return;
    this.fitting.set({ ...fit, mode });
    this.store.setTool(mode === 'move' ? 'grid-move' : 'grid-box');
  }

  setDraft(draft: VttGridDraft): void {
    const fit = this.fitting();
    if (fit) this.fitting.set({ ...fit, draft });
  }

  setBoxCells(cells: { across: number; down: number }): void {
    const fit = this.fitting();
    if (fit) this.fitting.set({ ...fit, ...cells });
  }

  save(): void {
    const fit = this.fitting();
    const map = this.mapSize();
    if (!fit || !map) return;
    // only the whole squares on the map (and in the drawn area), cell (0, 0) the first of them; tokens
    // keep their cell numbers
    const grid = gridOnMap(map, fit.draft);
    const { widthCells, heightCells } = grid;
    this.store.saveGrid(
      {
        cell_px: grid.cellPx,
        grid_offset_x: grid.gridOffset.x,
        grid_offset_y: grid.gridOffset.y,
        width_cells: widthCells,
        height_cells: heightCells,
      },
      () => this.end(),
    );
  }

  end(): void {
    if (!this.fitting()) return;
    this.fitting.set(null);
    this.store.setTool('select');
  }
}
