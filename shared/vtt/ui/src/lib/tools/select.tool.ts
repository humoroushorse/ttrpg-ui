import { Cell, VTT_MAX_GROUP_MOVE, VttPoint, VttSelectMode, VttToken, VttTokenMove } from '@ttrpg-ui/shared/vtt/models';
import {
  boxBetween,
  cellKey,
  floorCell,
  geometryOf,
  groupMove,
  pathMap,
  sameCell,
  VttPathMap,
} from '@ttrpg-ui/shared/vtt/util';
import { VttToolContext, VttToolFactory, VttToolHandler, VttToolPointer } from '../canvas-api';
import { previewDrag, previewGroup } from './route-preview';

/** A press on a token */
interface Press {
  token: VttToken;
  /** where on the token it was grabbed, in cells from its corner */
  grab: Cell;
  /** what moves with a drag: the token first, then the others selected that the viewer may move; empty when it can't move */
  group: VttToken[];
  /** pressed one of several selected: let go without moving, and it's selected alone */
  aloneOnClick: boolean;
  /** where the group is going; empty while it's where it started */
  moves: VttTokenMove[];
  /** on a grid: what's in the way, for one token's path (warned of, or found round) or a group's ends */
  map: VttPathMap | null;
  /** one token's stops on the way (its top-left at each); the drop still moves it where it's let go */
  stops: Cell[];
  /** one token's path as last shown, sent with the move for a game that counts it */
  path: Cell[] | null;
}

/** Off the grid: kept to a hundredth of a cell, so positions stay short */
const UNSNAPPED = geometryOf({ gridType: 'none' });
const hundredths = (cell: Cell): Cell => ({ x: Math.round(cell.x * 100) / 100, y: Math.round(cell.y * 100) / 100 });

/** A press on empty space that moves less than this (CSS pixels) is a click: it clears the selection */
const BOX_SLOP_PX = 4;

interface Box {
  /** where it was pressed, in cells and on screen */
  from: Cell;
  screen: VttPoint;
  mode: VttSelectMode;
  /** past BOX_SLOP_PX: a box, not a click */
  drawn: boolean;
}

/**
 * Press a token to select it; drag one you may move (the server said so) to show its path and
 * distance, and drop to move it. Alone on a grid, its path is straight with what's in its way lit red, or the
 * shortest way round (the viewer's `dragPath`); either way the drop moves it where it's let go. Dragging one of several selected moves the others you may move with it,
 * keeping their spacing. Shift-click adds a token to the selection, Cmd-click (Ctrl) flips it.
 * Drag over empty space to select the tokens whose center is inside the box (with Shift: add them; Cmd:
 * flip them); a click there clears the selection. One finger on a phone pans instead. Option-click (Alt) a
 * token for its quick reference, leaving the selection as it is. Hold Cmd (Ctrl) while dragging a token to
 * drop it off the grid, where the pointer is; read on each move, not at the press, since Ctrl-click is a
 * right click on macOS.
 */

class SelectTool implements VttToolHandler {
  private press: Press | null = null;
  private pan: VttPoint | null = null;
  private box: Box | null = null;
  private hoverKey = '';

  constructor(private readonly ctx: VttToolContext) {}

  down(pointer: VttToolPointer): void {
    const token = this.ctx.tokens.tokenAt(pointer.cells);
    if (token && pointer.alt) {
      this.ctx.emit.quickLook(token.id);
      return;
    }
    const mode: VttSelectMode = pointer.mod ? 'toggle' : pointer.shift ? 'add' : 'replace';
    if (!token) {
      // a finger pans; a mouse or pen draws a box
      if (pointer.pointerType === 'touch') {
        this.ctx.emit.select(null);
        this.pan = pointer.screen;
      } else {
        this.box = { from: pointer.cells, screen: pointer.screen, mode, drawn: false };
      }
      return;
    }
    if (mode !== 'replace') {
      this.ctx.emit.selectMany([token.id], mode);
      return;
    }
    const selected = this.ctx.tokens.isSelected(token.id) ? this.ctx.tokens.selectedTokens() : [];
    const several = selected.length > 1;
    if (!several) this.ctx.emit.select(token.id);
    const others = several ? selected.filter((t) => t.id !== token.id && t.canMove) : [];
    const group = token.canMove ? [token, ...others] : [];
    const scene = this.ctx.scene();
    const snaps = !!scene && !!this.ctx.geometry()?.snaps;
    // a group's own tokens aren't in its way
    const inTheWay = this.ctx.tokens.all().filter((t) => !group.some((g) => g.id === t.id));
    this.press = {
      token,
      grab: { x: pointer.cells.x - token.cell.x, y: pointer.cells.y - token.cell.y },
      group,
      aloneOnClick: several,
      moves: [],
      map: snaps && scene ? pathMap(scene, inTheWay, token, this.ctx.system, this.ctx.terrain(), this.explain()) : null,
      stops: [],
      path: null,
    };
    if (token.canMove) {
      this.ctx.tokens.startDrag(this.press.group.map((t) => t.id));
      this.ctx.setCursor('grabbing');
    }
  }

  move(pointer: VttToolPointer): void {
    if (this.box) {
      this.drawBox(this.box, pointer);
      return;
    }
    if (this.pan) {
      this.ctx.panBy(pointer.screen.x - this.pan.x, pointer.screen.y - this.pan.y);
      this.pan = pointer.screen;
      return;
    }
    const scene = this.ctx.scene();
    const geometry = this.ctx.geometry();
    const press = this.press;
    if (!press?.group.length || !scene || !geometry) return;
    const { token } = press;
    const placing = pointer.mod ? UNSNAPPED : geometry;
    const target = hundredths(placing.place(scene, pointer.cells, press.grab, token.sizeCells));
    const moves = groupMove(press.group, { x: target.x - token.cell.x, y: target.y - token.cell.y }, scene);
    // only when the spot changes: the pointer moves hundreds of times, the cell a few
    if (sameCell(moves[0]?.cell ?? token.cell, press.moves[0]?.cell ?? token.cell)) return;
    press.moves = moves;
    this.ctx.tokens.dragTo(moves.length ? moves : press.group.map((t) => ({ tokenId: t.id, cell: t.cell })));
    this.showDrag(press, pointer.mod);
  }

  /** A right-click or S while dragging one token: a stop where it is now */
  addStop(): void {
    const press = this.press;
    const at = press?.moves[0]?.cell;
    if (!press || press.group.length !== 1 || !at) return;
    const last = press.stops.at(-1) ?? press.token.cell;
    if (sameCell(last, at)) return;
    press.stops = [...press.stops, { ...at }];
    this.showDrag(press, false);
  }

  /** Backspace while dragging: the last stop dropped (the selection isn't removed mid-drag) */
  removeStop(): boolean {
    const press = this.press;
    if (!press?.group.length) return false;
    if (press.stops.length) {
      press.stops = press.stops.slice(0, -1);
      this.showDrag(press, false);
    }
    return true;
  }

  /** the path: one token's through its stops, warned of or found round; a group's lead, and every end */
  private showDrag(press: Press, offGrid: boolean): void {
    const { moves, token } = press;
    press.path = null;
    if (!moves.length) {
      this.ctx.preview.clear();
      return;
    }
    // off the grid (Cmd/Ctrl) a straight line, nothing to find a way round
    const map = offGrid ? null : press.map;
    if (press.group.length > 1 && map) {
      const sizes = new Map(press.group.map((t) => [t.id, t.sizeCells]));
      press.path = null;
      previewGroup(this.ctx, token, moves, sizes, map);
    } else {
      press.path = previewDrag(this.ctx, token, moves[0].cell, map, press.group.length === 1 ? press.stops : []);
    }
  }

  up(pointer: VttToolPointer): void {
    this.pan = null;
    const box = this.box;
    if (box) {
      this.box = null;
      this.ctx.preview.clear();
      if (box.drawn) {
        const ids = this.ctx.tokens.tokensInBox(box.from, pointer.cells).map((t) => t.id);
        // an empty box clears as a click does, so a locked frame stays open
        if (ids.length || box.mode !== 'replace') this.ctx.emit.selectMany(ids, box.mode);
        else this.ctx.emit.select(null);
      } else if (box.mode === 'replace') {
        this.ctx.emit.select(null);
      }
      return;
    }
    const press = this.press;
    if (!press) return;
    this.press = null;
    this.ctx.preview.clear();
    const { moves } = press;
    if (press.group.length) {
      // too many: back at once, and the store says why
      this.ctx.tokens.endDrag(
        press.group.map((t) => t.id),
        moves.length > 0 && moves.length <= VTT_MAX_GROUP_MOVE,
      );
      this.ctx.setCursor('grab');
    }
    const path = press.path;
    const ends = path?.at(-1);
    if (moves.length === 1 && path && ends && sameCell(ends, moves[0].cell))
      this.ctx.emit.move([{ ...moves[0], path }]);
    else if (moves.length) this.ctx.emit.move(moves);
    else if (press.aloneOnClick) this.ctx.emit.select(press.token.id);
    this.hoverKey = '';
  }

  cancel(): void {
    this.pan = null;
    if (this.box) {
      this.box = null;
      this.ctx.preview.clear();
    }
    const press = this.press;
    if (!press) return;
    this.press = null;
    this.ctx.preview.clear();
    if (press.group.length)
      this.ctx.tokens.endDrag(
        press.group.map((t) => t.id),
        false,
      );
    this.ctx.setCursor('');
    this.hoverKey = '';
  }

  private drawBox(box: Box, pointer: VttToolPointer): void {
    const scene = this.ctx.scene();
    if (!scene) return;
    if (!box.drawn && Math.hypot(pointer.screen.x - box.screen.x, pointer.screen.y - box.screen.y) < BOX_SLOP_PX)
      return;
    box.drawn = true;
    const cells = boxBetween(box.from, pointer.cells);
    const { cellPx, gridOffset } = scene;
    const count = this.ctx.tokens.tokensInBox(box.from, pointer.cells).length;
    this.ctx.preview.showBox(
      {
        x: gridOffset.x + cells.x * cellPx,
        y: gridOffset.y + cells.y * cellPx,
        width: cells.width * cellPx,
        height: cells.height * cellPx,
      },
      count === 1 ? '1 token' : `${count} tokens`,
    );
  }

  /** the viewer's learning note: say why a drag may pass a creature */
  private explain(): boolean {
    return this.ctx.measure.settings().explain;
  }

  hover(pointer: VttToolPointer): void {
    const key = cellKey(floorCell(pointer.cells));
    if (key === this.hoverKey) return;
    this.hoverKey = key;
    const token = this.ctx.tokens.tokenAt(pointer.cells);
    this.ctx.setCursor(token ? (token.canMove ? 'grab' : 'pointer') : '');
    // a token's own frame says what it is: the areas under it wait until the pointer leaves it
    const ids = token ? [] : this.ctx.areas.at(pointer.cell).map((area) => area.id);
    this.ctx.areas.highlight(ids);
    this.ctx.emit.areasHover(ids, ids.length ? pointer.screen : null);
  }
}

export const selectTool: VttToolFactory = { id: 'select', create: (ctx) => new SelectTool(ctx) };
