import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { Cell, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { TableSceneActions } from './table-scene-actions';

type Went = DndVttModels.Links.VttTokenWentPayload;

/** "row 4, column 7", as the token list says a cell */
const cellText = (cell: Cell) => `row ${Math.floor(cell.y) + 1}, column ${Math.floor(cell.x) + 1}`;

/**
 * Where a token went through a scene link (docs/vtt/lld-dnd.md, "Scene links"), for everyone who sees it. On the
 * same scene: an arrow from the tile to where it came out and a ring on it, read out with its new place. To another:
 * a toast on the scene it left (DMs: Open), the ring where it comes in. A player's tab that follows its character
 * there marks it once that scene has loaded.
 */
@Injectable()
export class TableWent {
  private readonly store = inject(DndVttTableStore);
  private readonly sceneActions = inject(TableSceneActions);
  private readonly notifications = inject(SharedNotificationService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly gm = computed(() => this.store.role() === 'gm');
  /** a token of the viewer's that went to another scene, to mark once the tab is there */
  private readonly following = signal<{ tokenId: string; sceneId: string } | null>(null);
  /**
   * the tokens as they were before the latest events: the store passes token.went on once it has applied them all,
   * so one gone to another scene is only here
   */
  private before: ReadonlyMap<string, VttToken<DndVttModels.Vtt.DndTokenData>> = new Map();

  constructor() {
    const subscription = this.store.systemFeed.subscribe((event) => {
      if (event.type === 'system' && event.name === 'token.went') this.went(event.payload as Went, event.sceneId);
    });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
    effect(() => {
      const tokens = this.store.tokens();
      untracked(() => (this.before = tokens));
    });
    effect(() => {
      const follow = this.following();
      const token =
        follow && this.store.scene()?.id === follow.sceneId ? this.store.tokens().get(follow.tokenId) : null;
      if (!token) return;
      untracked(() => {
        this.following.set(null);
        this.store.markWent(token.cell, token.sizeCells);
      });
    });
  }

  private went(went: Went, sceneId: string | null): void {
    const shown = this.store.scene()?.id;
    if (!shown || sceneId !== shown) return;
    const token = this.store.tokens().get(went.token_id) ?? this.before.get(went.token_id);
    const name = token?.name || 'A token';
    const size = token?.sizeCells ?? 1;
    const to = { x: went.to.x, y: went.to.y };
    const from = { x: went.from.x, y: went.from.y };
    if (went.from.scene_id === went.to.scene_id) {
      this.store.markWent(to, size, from);
      const where = went.from.description ? ` ${went.from.description}` : ' through';
      void this.announcer.announce(`${name} went${where}, now at ${cellText(to)}`, 'polite');
      return;
    }
    if (shown === went.to.scene_id) {
      this.store.markWent(to, size);
      const cameFrom = went.to.description ? ` from ${went.to.description}` : '';
      void this.announcer.announce(`${name} came in${cameFrom}, at ${cellText(to)}`, 'polite');
      return;
    }
    // the scene it left: its players' tabs follow it, so they look for it there
    if (token?.canMove && !this.gm()) this.following.set({ tokenId: went.token_id, sceneId: went.to.scene_id });
    const where = went.from.description ? ` ${went.from.description}` : ' through';
    const scene = this.gm() ? this.store.scenes().find((s) => s.id === went.to.scene_id)?.name : undefined;
    const message = `${name} went${where}${scene ? `, to ${scene}` : ''}`;
    this.notifications
      .open({ message, state: 'info', ...(this.gm() ? { actions: [{ label: 'Open' }] } : {}) })
      .subscribe((used) => used === 'Open' && this.sceneActions.open(went.to.scene_id));
  }
}
