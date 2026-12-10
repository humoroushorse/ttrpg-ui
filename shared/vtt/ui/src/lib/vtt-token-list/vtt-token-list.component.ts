import { LiveAnnouncer } from '@angular/cdk/a11y';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  VTT_MAX_GROUP_MOVE,
  VTT_SYSTEM,
  VttContextMenu,
  VttScene,
  VttSelectMode,
  VttToken,
  VttTokenMove,
} from '@ttrpg-ui/shared/vtt/models';
import { groupMove } from '@ttrpg-ui/shared/vtt/util';
import { VttPanelHandleDirective, VttPanelMoveComponent } from '../vtt-panel/vtt-panel.directive';
import { placeOf, readingOrder, stepFrom, stepOf } from './token-order';

/**
 * The scene's tokens as a list: the keyboard's and screen readers' way onto the map, which they can't
 * see. One Tab stop (a listbox), in reading order; each says what it is and where.
 *  - Up, Down, Home, End: another token
 *  - Enter: select it alone (its details open, as a click on it does)
 *  - Space: add it to the selection, or take it out (the page's bulk actions); Shift-click and Cmd-click
 *    (Ctrl) do the same with a mouse
 *  - Shift + arrow keys: move it a cell (tokens you may move), as a drag does; on one of several selected,
 *    all of them you may move, or none at an edge
 *  - Shift + F10 or the menu key: its right-click menu
 *  - Esc: deselect
 */
@Component({
  selector: 'lib-vtt-token-list',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, VttPanelHandleDirective, VttPanelMoveComponent],
  templateUrl: './vtt-token-list.component.html',
  styleUrl: './vtt-token-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VttTokenListComponent {
  readonly scene = input<VttScene | null>(null);
  readonly tokens = input<ReadonlyMap<string, VttToken>>(new Map());
  readonly selectedIds = input<readonly string[]>([]);
  readonly tokenSelect = output<string | null>();
  /** Several: Space, Shift-click, Cmd-click (Ctrl) */
  readonly tokensSelect = output<{ tokenIds: string[]; mode: VttSelectMode }>();
  /** One token, or the selection moved together */
  readonly tokensMove = output<VttTokenMove[]>();
  readonly contextMenu = output<VttContextMenu>();
  readonly dismiss = output<void>();

  private readonly system = inject(VTT_SYSTEM);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** the token with the Tab stop; the first when it's gone */
  private readonly focusedId = signal<string | null>(null);

  protected readonly rows = computed(() =>
    readingOrder(this.tokens().values()).map((token) => ({ token, label: this.label(token) })),
  );
  protected readonly selectedSet = computed(() => new Set(this.selectedIds()));
  protected readonly tabStopId = computed(() => {
    const rows = this.rows();
    const focused = this.focusedId();
    return rows.some((row) => row.token.id === focused) ? focused : (rows[0]?.token.id ?? null);
  });

  constructor() {
    // selected on the map (or anywhere): the list's Tab stop and scroll follow, focus stays where it is
    effect(() => {
      const ids = this.selectedIds();
      const selected = ids[ids.length - 1];
      if (!selected) return;
      untracked(() => {
        this.focusedId.set(selected);
        afterNextRender(() => this.row(selected)?.scrollIntoView({ block: 'nearest' }), { injector: this.injector });
      });
    });
  }

  /** A click: alone, or with Shift added, with Cmd (Ctrl) flipped */
  protected onClick(event: MouseEvent, tokenId: string): void {
    if (event.metaKey || event.ctrlKey) this.tokensSelect.emit({ tokenIds: [tokenId], mode: 'toggle' });
    else if (event.shiftKey) this.tokensSelect.emit({ tokenIds: [tokenId], mode: 'add' });
    else this.tokenSelect.emit(tokenId);
  }

  protected onFocus(tokenId: string): void {
    this.focusedId.set(tokenId);
  }

  protected onKey(event: KeyboardEvent, token: VttToken): void {
    const rows = this.rows();
    const at = rows.findIndex((row) => row.token.id === token.id);
    const go = (index: number) => this.focusRow(rows[Math.min(Math.max(index, 0), rows.length - 1)]?.token.id);
    if (event.shiftKey && event.key.startsWith('Arrow')) {
      event.preventDefault();
      this.move(token, event.key);
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
        go(at + 1);
        break;
      case 'ArrowUp':
        go(at - 1);
        break;
      case 'Home':
        go(0);
        break;
      case 'End':
        go(rows.length - 1);
        break;
      case 'Enter':
        this.tokenSelect.emit(token.id);
        break;
      case ' ':
        this.tokensSelect.emit({ tokenIds: [token.id], mode: 'toggle' });
        break;
      case 'Escape':
        this.tokenSelect.emit(null);
        break;
      case 'F10':
        if (!event.shiftKey) return;
        this.openMenu(event, token);
        break;
      case 'ContextMenu':
        this.openMenu(event, token);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  /** A right-click on a row: the token's menu, as on the map */
  protected onContextMenu(event: MouseEvent, token: VttToken): void {
    if (event.shiftKey) return;
    this.openMenu(event, token);
  }

  private openMenu(event: Event, token: VttToken): void {
    event.preventDefault();
    const row = event.currentTarget as HTMLElement;
    const box = row.getBoundingClientRect();
    const mouse = event instanceof MouseEvent && event.button === 2;
    const client = mouse ? { x: event.clientX, y: event.clientY } : { x: box.left, y: box.bottom };
    this.contextMenu.emit({ cell: token.cell, tokenId: token.id, client });
  }

  private move(token: VttToken, key: string): void {
    const scene = this.scene();
    const selected = this.selectedSet();
    if (selected.has(token.id) && selected.size > 1) {
      this.moveSelection(token, key, scene);
      return;
    }
    if (!token.canMove) {
      void this.announcer.announce(`You can't move ${token.name || 'this token'}`, 'assertive');
      return;
    }
    const cell = scene ? stepFrom(token, key, scene) : null;
    if (!cell) {
      void this.announcer.announce('At the edge of the scene', 'assertive');
      return;
    }
    this.tokensMove.emit([{ tokenId: token.id, cell }]);
    void this.announcer.announce(`${token.name || 'Token'} to ${placeOf(cell)}`, 'polite');
    this.keepFocus(token.id);
  }

  /** Every selected token the viewer may move, one cell; none when one of them is at the edge */
  private moveSelection(focused: VttToken, key: string, scene: VttScene | null): void {
    const tokens = this.tokens();
    const selected = this.selectedIds().flatMap((id) => tokens.get(id) ?? []);
    const movable = selected.filter((token) => token.canMove);
    const way = stepOf(key);
    const moves = scene && way ? groupMove(movable, way.step, scene) : [];
    let refused: string | null = null;
    if (!movable.length) refused = "You can't move any of these tokens";
    else if (movable.length > VTT_MAX_GROUP_MOVE) refused = `Move at most ${VTT_MAX_GROUP_MOVE} tokens at once`;
    else if (!way || !moves.length) refused = 'At the edge of the scene';
    if (refused || !way) {
      void this.announcer.announce(refused ?? 'At the edge of the scene', 'assertive');
      return;
    }
    this.tokensMove.emit(moves);
    const stayed = selected.length - movable.length;
    const count = movable.length === 1 ? '1 token' : `${movable.length} tokens`;
    const skipped = stayed ? `; ${stayed} you can't move stayed` : '';
    void this.announcer.announce(`${count} moved ${way.direction}${skipped}`, 'polite');
    this.keepFocus(focused.id);
  }

  // a new place can re-sort the list, and moving a focused row can drop its focus
  private keepFocus(tokenId: string): void {
    afterNextRender(() => this.focusRow(tokenId), { injector: this.injector });
  }

  private focusRow(tokenId: string | undefined): void {
    if (!tokenId) return;
    this.focusedId.set(tokenId);
    this.row(tokenId)?.focus();
  }

  private row(tokenId: string): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(`[data-token-id="${CSS.escape(tokenId)}"]`);
  }

  /** "Goblin #3, hostile, bloodied, row 4, column 7" */
  private label(token: VttToken): string {
    const what = this.system.describe?.(token);
    return [token.name || 'Unnamed token', what, placeOf(token.cell)].filter(Boolean).join(', ');
  }
}
