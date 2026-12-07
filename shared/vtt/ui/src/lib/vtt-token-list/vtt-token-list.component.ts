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
import { Cell, VTT_SYSTEM, VttContextMenu, VttScene, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { VttPanelHandleDirective, VttPanelMoveComponent } from '../vtt-panel/vtt-panel.directive';
import { placeOf, readingOrder, stepFrom } from './token-order';

/**
 * The scene's tokens as a list: the keyboard's and screen readers' way onto the map, which they can't
 * see. One Tab stop (a listbox), in reading order; each says what it is and where.
 *  - Up, Down, Home, End: another token
 *  - Enter or Space: select it (its details open, as a click on it does)
 *  - Shift + arrow keys: move it a cell (tokens you may move), as a drag does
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
  readonly selectedId = input<string | null>(null);
  readonly tokenSelect = output<string | null>();
  readonly tokenMove = output<{ tokenId: string; cell: Cell }>();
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
  protected readonly tabStopId = computed(() => {
    const rows = this.rows();
    const focused = this.focusedId();
    return rows.some((row) => row.token.id === focused) ? focused : (rows[0]?.token.id ?? null);
  });

  constructor() {
    // selected on the map (or anywhere): the list's Tab stop and scroll follow, focus stays where it is
    effect(() => {
      const selected = this.selectedId();
      if (!selected) return;
      untracked(() => {
        this.focusedId.set(selected);
        afterNextRender(() => this.row(selected)?.scrollIntoView({ block: 'nearest' }), { injector: this.injector });
      });
    });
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
      case ' ':
        this.tokenSelect.emit(token.id);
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
    if (!token.canMove) {
      void this.announcer.announce(`You can't move ${token.name || 'this token'}`, 'assertive');
      return;
    }
    const cell = scene ? stepFrom(token, key, scene) : null;
    if (!cell) {
      void this.announcer.announce('At the edge of the scene', 'assertive');
      return;
    }
    this.tokenMove.emit({ tokenId: token.id, cell });
    void this.announcer.announce(`${token.name || 'Token'} to ${placeOf(cell)}`, 'polite');
    // a new place can re-sort the list, and moving a focused row can drop its focus
    afterNextRender(() => this.focusRow(token.id), { injector: this.injector });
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
