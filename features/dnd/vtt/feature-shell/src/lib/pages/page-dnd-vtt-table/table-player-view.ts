import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, effect, inject, Injectable, untracked } from '@angular/core';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type ViewAs = DndVttModels.PlayerView.DndViewAs;

/**
 * Player view on the table page (docs/vtt/lld-dnd.md, "Player view"): the DMs' View as a player menu, the banner
 * while viewing, with where that player really is, and Back to DM view.
 */
@Injectable()
export class TablePlayerView {
  private readonly store = inject(DndVttTableStore);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly notifications = inject(SharedNotificationService);

  readonly newPlayer = DndVttModels.PlayerView.NEW_PLAYER;
  /** the menu's players, each with their characters ("Ana: Kira, Bram") */
  readonly players = computed(() => {
    const characters = this.store.characters();
    return this.store
      .members()
      .filter((member) => member.role === 'player')
      .map((member) => {
        const name = member.username ?? 'A player';
        const theirs = characters.filter((c) => c.owner_id === member.user_id).map((c) => c.name);
        const player: ViewAs = { userId: member.user_id, name };
        return { player, label: theirs.length ? `${name}: ${theirs.join(', ')}` : name };
      });
  });

  /** "Viewing as Ana", and where Ana really is when it isn't here */
  readonly banner = computed(() => {
    const viewingAs = this.store.viewingAs();
    if (!viewingAs) return null;
    const viewing = this.store.viewing();
    const who = viewingAs.userId ? viewingAs.name : 'A new player';
    let where: string | null = null;
    if (viewing?.curtained) where = `${who} sees the curtain`;
    else if (viewingAs.userId && viewing && viewing.scene_id !== this.store.scene()?.id) {
      const scene = this.store.scenes().find((s) => s.id === viewing.scene_id)?.name;
      where = viewing.scene_id ? `${who} is on ${scene ?? 'another scene'}` : `${who} has no scene yet`;
    }
    return { title: `Viewing as ${viewingAs.name}`, where };
  });

  constructor() {
    // the view can't be read any more (the player left the campaign, or became a DM), or came back as the DM's own
    // (a server from before player view): back to the DM's, rather than a banner over what players don't see
    effect(() => {
      const viewingAs = this.store.viewingAs();
      const status = this.store.status();
      const notAsThem = status === 'ready' && this.store.role() === 'gm';
      if (!viewingAs || (status !== 'gone' && !notAsThem)) return;
      untracked(() => {
        const why = notAsThem ? "the server didn't read the table as them" : this.store.goneReason();
        this.store.endPlayerView();
        const message = `Couldn't see the table as ${viewingAs.name}${why ? `: ${why}` : '.'}`;
        this.notifications.open({ message, state: 'error' }).subscribe();
      });
    });
  }

  /** the menu opening: the campaign's players, fresh */
  loadPlayers(): void {
    this.store.loadMembers();
  }

  view(player: ViewAs): void {
    this.store.viewAsPlayer(player);
    void this.announcer.announce(`Viewing the table as ${player.name}`, 'polite');
  }

  back(): void {
    this.store.endPlayerView();
    void this.announcer.announce('Back to the DM view', 'polite');
  }
}
