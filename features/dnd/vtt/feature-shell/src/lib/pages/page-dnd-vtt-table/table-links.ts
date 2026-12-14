import { LiveAnnouncer } from '@angular/cdk/a11y';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Cell, VttArea, VttToken, VttToolId } from '@ttrpg-ui/shared/vtt/models';
import { cellId } from '@ttrpg-ui/shared/vtt/util';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttTableStore, footprint } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttLayerLink, DndVttNewLink, DndVttPassage, LINKS_LAYER } from '@ttrpg-ui/features/dnd/vtt/ui';
import { MenuItem } from './table-menu';
import { TableSceneActions } from './table-scene-actions';

type Link = DndVttModels.Links.VttSceneLink;
type LinkEnd = DndVttModels.Links.VttSceneLinkEnd;
type Side = DndVttModels.Links.DndLinkSide;
type Token = VttToken<DndVttModels.Vtt.DndTokenData>;

/** A link a token is on and may go through, to its far end */
interface Passage {
  link: Link;
  far: LinkEnd;
}

const { DND_LINK_ICON, LINK_PLAYERS, linkFinished, otherEnd } = DndVttModels.Links;

/** The link tool's id (VTT_TOOLS) */
export const LINK_TOOL: VttToolId = 'dnd-link';

/** A link's tile being picked */
interface Placing {
  /** a new link, before its first end is made (link.add) */
  draft: DndVttNewLink | null;
  /** the end's link; a new link's is found by its first end's tile once its link.added comes in */
  linkId: string | null;
  firstEnd: { sceneId: string; x: number; y: number } | null;
  end: Side;
  /** the scene the end goes on: the table opens it */
  sceneId: string;
  description: string;
}

/** What the tool shows at a tile, and why it can't go there, if it can't */
export interface DndLinkPreview {
  cell: Cell;
  label: string;
  warning: string | null;
}

/** "row 4, column 7": counted from 1, as people say them */
const placeOf = (cell: Cell) => `row ${cell.y + 1}, column ${cell.x + 1}`;

/**
 * Scene links on the table page (docs/vtt/lld-dnd.md, "Scene links"): what the map, Layers and the hover text show
 * of them, the DMs' right-click menu on their tiles, and picking an end's tile with the link tool
 * (table-link.tool.ts) or the link bar's cell cursor. A new link's far end on another scene opens that scene, the
 * tool still on.
 */
@Injectable()
export class TableLinks {
  private readonly store = inject(DndVttTableStore);
  private readonly settings = inject(VttSettingsService);
  private readonly sceneActions = inject(TableSceneActions);
  private readonly confirm = inject(SharedConfirmService);
  private readonly notifications = inject(SharedNotificationService);
  private readonly announcer = inject(LiveAnnouncer);

  readonly placing = signal<Placing | null>(null);
  private readonly cursor = signal<Cell | null>(null);
  /** clears the tool's preview, as picking ends without the pointer moving (Esc) */
  clearPreview: (() => void) | null = null;
  private toolBefore: VttToolId = 'select';

  private readonly gm = computed(() => this.store.role() === 'gm');
  private readonly sceneNames = computed(() => new Map(this.store.scenes().map((s) => [s.id, s.name])));
  /** Layers is offered while the scene has areas or links the viewer sees */
  readonly layersOffered = computed(() => this.store.areas().length > 0 || this.store.links().length > 0);

  /** the link whose end is being placed, once the table has it */
  private readonly placingLink = computed(() => {
    const placing = this.placing();
    const first = placing?.firstEnd;
    return (
      this.store
        .links()
        .find((link) =>
          placing?.linkId
            ? link.id === placing.linkId
            : !!first &&
              link.ends.some((e) => e.side === 0 && e.scene_id === first.sceneId && e.x === first.x && e.y === first.y),
        ) ?? null
    );
  });

  /** what the link bar shows */
  readonly view = computed(() => {
    const placing = this.placing();
    if (!placing) return null;
    const title = placing.draft
      ? `New scene link: ${placing.description}`
      : placing.firstEnd
        ? `Its far end: ${placing.description}`
        : `Moving ${placing.description}`;
    const there = this.sceneNames().get(placing.sceneId) ?? 'its scene';
    const hint =
      this.store.scene()?.id === placing.sceneId
        ? 'Click the tile for it, or Esc to cancel.'
        : `It goes on ${there}: open it to place it.`;
    return { title, hint };
  });

  private readonly cursorPreview = computed(() => {
    const cell = this.cursor();
    return cell ? this.previewAt(cell) : null;
  });

  readonly cursorLabel = computed(() => {
    const cell = this.cursor();
    const preview = this.cursorPreview();
    if (!cell) return '';
    return preview?.warning ? `${placeOf(cell)}: ${preview.warning}` : placeOf(cell);
  });

  /** the keyboard's tile, drawn as an area (the mouse's is the link tool's preview) */
  readonly cursorArea = computed<VttArea | null>(() => {
    const preview = this.cursorPreview();
    if (!preview) return null;
    const { x, y } = preview.cell;
    return { id: 'link-cursor', runs: [[y, x, x]], tone: preview.warning ? 'bad' : 'link', muted: true };
  });

  /** each end on the scene shown with a tile, as the map draws it, unless the viewer hides it in Layers */
  readonly mapAreas = computed<VttArea[]>(() => {
    const scene = this.store.scene();
    const { hidden, hiddenItems } = this.settings.layers();
    if (!scene || hidden.includes(LINKS_LAYER)) return [];
    return this.store
      .links()
      .filter((link) => !hiddenItems.includes(link.id))
      .flatMap((link) =>
        this.endsHere(link).map((end): VttArea => {
          const { name, description } = this.hoverOf(link, end);
          return {
            id: endId(link, end.side),
            runs: [[end.y ?? 0, end.x ?? 0, end.x ?? 0]],
            tone: 'link',
            // unfinished: only the DMs see it, and nothing goes through yet
            muted: !linkFinished(link),
            icon: link.players === 'hidden' ? 'visibility_off' : DND_LINK_ICON,
            name,
            description,
            pickable: false,
          };
        }),
      );
  });

  /** the Layers panel's Scene links: one item a link */
  readonly layerLinks = computed<DndVttLayerLink[]>(() =>
    this.store.links().map((link) => {
      const here = this.endsHere(link);
      const name = here.map((end) => end.description).join(' and ') || link.ends[0]?.description || 'Scene link';
      return { id: link.id, name, description: this.leadsTo(link, here[0] ?? null), note: this.note(link) };
    }),
  );

  constructor() {
    // another tool picked: picking stops, the link as it is
    effect(() => {
      if (this.store.tool() !== LINK_TOOL && untracked(this.placing)) untracked(() => this.end(false));
    });
  }

  /** The hover text of the ends among these map ids (the areas' are TableAreas') */
  hoverEntries(ids: readonly string[]): { id: string; name: string; description: string | null }[] {
    return this.mapAreas()
      .filter((area) => ids.includes(area.id))
      .map((area) => ({ id: area.id, name: area.name ?? '', description: area.description ?? null }));
  }

  /** DM tools' New: its first end's tile, on the scene shown */
  start(draft: DndVttNewLink): void {
    const scene = this.store.scene();
    if (!scene) return;
    this.begin({
      draft,
      linkId: null,
      firstEnd: null,
      end: 0,
      sceneId: scene.id,
      description: draft.description,
    });
  }

  /** A new tile for an end, or an unfinished one's first; on another scene, the table opens it */
  moveEnd(linkId: string, side: Side): void {
    const link = this.store.links().find((l) => l.id === linkId);
    const end = link?.ends.find((e) => e.side === side);
    if (!link || !end) return;
    this.begin({ draft: null, linkId, firstEnd: null, end: side, sceneId: end.scene_id, description: end.description });
    if (end.scene_id !== this.store.scene()?.id) this.sceneActions.open(end.scene_id);
  }

  /** What the end would be at the tile under the pointer (cells, fractions kept); null off the scene or elsewhere */
  previewAt(at: Cell): DndLinkPreview | null {
    const placing = this.placing();
    const scene = this.store.scene();
    if (!placing || !scene || scene.id !== placing.sceneId) return null;
    const cell = { x: Math.floor(at.x), y: Math.floor(at.y) };
    if (cell.x < 0 || cell.y < 0 || cell.x >= scene.widthCells || cell.y >= scene.heightCells) return null;
    const taken = this.endAt(cell);
    const own = taken && taken.link.id === this.placingLink()?.id && taken.end.side === placing.end;
    const warning = taken && !own ? `taken by ${taken.end.description}` : null;
    return { cell, label: placing.description, warning };
  }

  /** The tool's click or the cursor's Enter: the end goes on the tile */
  place(at: Cell): void {
    const placing = this.placing();
    const preview = this.previewAt(at);
    if (!placing || this.store.busy()) return;
    if (!preview) {
      const there = this.sceneNames().get(placing.sceneId) ?? 'its scene';
      void this.announcer.announce(`Open ${there} to place ${placing.description}`, 'assertive');
      return;
    }
    if (preview.warning) {
      void this.announcer.announce(`That tile is ${preview.warning}`, 'assertive');
      return;
    }
    const { x, y } = preview.cell;
    const draft = placing.draft;
    if (draft) {
      const fields = {
        description: draft.description,
        far_description: draft.farDescription,
        players: draft.players,
        through_on_arrival: draft.throughOnArrival,
      };
      this.store.addLink({ ...fields, x, y, far_scene_id: draft.farSceneId }, () =>
        this.firstEndMade(draft, { sceneId: placing.sceneId, x, y }),
      );
      return;
    }
    const link = this.placingLink();
    if (!link) {
      const gone = placing.linkId !== null;
      void this.announcer.announce(
        gone ? 'That scene link is gone' : 'The new link is on its way: try again',
        'assertive',
      );
      if (gone) this.end(true);
      return;
    }
    this.store.updateLink(link.id, { end: placing.end, x, y }, () => this.endPlaced(placing, link));
  }

  /** The link bar's cell cursor: it starts on the end's tile, or the scene's middle */
  moveCursor(step: Cell): void {
    const scene = this.store.scene();
    if (!scene) return;
    const cursor = this.cursor();
    if (!cursor) {
      const end = this.placingLink()?.ends.find((e) => e.side === this.placing()?.end);
      const onTile = end && end.scene_id === scene.id && end.x !== null && end.y !== null;
      this.cursor.set(
        onTile
          ? { x: end.x ?? 0, y: end.y ?? 0 }
          : { x: Math.floor(scene.widthCells / 2), y: Math.floor(scene.heightCells / 2) },
      );
    } else {
      this.cursor.set({
        x: Math.min(Math.max(cursor.x + step.x, 0), scene.widthCells - 1),
        y: Math.min(Math.max(cursor.y + step.y, 0), scene.heightCells - 1),
      });
    }
    void this.announcer.announce(this.cursorLabel(), 'polite');
  }

  cursorPlace(): void {
    const cell = this.cursor();
    if (!cell) this.moveCursor({ x: 0, y: 0 });
    else this.place(cell);
  }

  /** Esc from the map */
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !event.defaultPrevented && this.placing()) this.cancel();
  }

  /** A new link's far end not placed yet: it stays, unfinished, to be placed from DM tools */
  cancel(): void {
    const placing = this.placing();
    if (placing?.firstEnd) {
      const message = `${placing.description} isn't placed yet. Place it from DM tools → Areas → Scene links.`;
      this.notifications.open({ message, state: 'info' }).subscribe();
    }
    this.end(true);
  }

  /**
   * The links a token is on that the viewer may send it through: DMs any finished one, players a usable one with a
   * token they may move
   */
  passagesOf(token: Token): Passage[] {
    const cells = new Set(footprint(token));
    return this.store.links().flatMap((link) => {
      if (!linkFinished(link) || !(this.gm() || (link.players === 'usable' && token.canMove))) return [];
      const here = this.endsHere(link).find((end) => cells.has(cellId(end.x ?? 0, end.y ?? 0)));
      const far = here && otherEnd(link, here.side);
      return far ? [{ link, far }] : [];
    });
  }

  /** The frame's buttons, DMs': "Go Upstairs" */
  passageButtons(token: Token): DndVttPassage[] {
    if (!this.gm()) return [];
    return this.passagesOf(token).map(({ link, far }) => ({ linkId: link.id, label: `Go ${far.description}` }));
  }

  /** A token's right-click menu: "Go Upstairs" for each link it's on */
  passageItems(token: Token): MenuItem[] {
    return this.passagesOf(token).map(({ link, far }) => ({
      label: `Go ${far.description}`,
      icon: DND_LINK_ICON,
      run: () => this.goThrough(token.id, link.id),
    }));
  }

  /**
   * Through the link: on this scene a jump; to another, a DM stays here with a snackbar to open it, and a player's
   * tab follows their character there (its member.moved)
   */
  goThrough(tokenId: string, linkId: string): void {
    const token = this.store.tokens().get(tokenId);
    const passage = token && this.passagesOf(token).find((p) => p.link.id === linkId);
    if (!token || !passage) return;
    const name = token.name || 'The token';
    const { far } = passage;
    this.store.goThroughLink(linkId, tokenId, () => {
      if (far.scene_id === this.store.scene()?.id || !this.gm()) {
        void this.announcer.announce(`${name} went ${far.description}`, 'polite');
        return;
      }
      const scene = this.sceneNames().get(far.scene_id) ?? 'another scene';
      this.notifications
        .open({
          message: `${name} went ${far.description}, to ${scene}.`,
          state: 'success',
          actions: [{ label: 'Open' }],
        })
        .subscribe((used) => used === 'Open' && this.sceneActions.open(far.scene_id));
    });
  }

  /** Delete…, from DM tools or the menu: asks first */
  remove(link: Link): void {
    const name = this.endsHere(link)[0]?.description ?? link.ends[0]?.description ?? 'the scene link';
    this.confirm
      .ask({
        title: `Delete ${name}?`,
        message: 'Both its ends go, for everyone.',
        confirm: 'Delete',
        danger: true,
      })
      .subscribe((yes) => yes && this.store.removeLink(link.id));
  }

  /** The DMs' right-click on a tile: a submenu for the link end there */
  menuItems(at: Cell): MenuItem[] {
    const cell = { x: Math.floor(at.x), y: Math.floor(at.y) };
    const here = this.endAt(cell);
    const item = here ? this.menuOf(here.link, here.end) : null;
    return item ? [item] : [];
  }

  /** Shift + F10 on a link in Layers: the same menu, for its first end on this scene */
  menuItem(linkId: string): MenuItem | null {
    const link = this.store.links().find((l) => l.id === linkId);
    const end = link && (this.endsHere(link)[0] ?? link.ends.find((e) => e.scene_id === this.store.scene()?.id));
    return link && end ? this.menuOf(link, end) : null;
  }

  private menuOf(link: Link, end: LinkEnd): MenuItem | null {
    if (!this.gm()) return null;
    const far = otherEnd(link, end.side);
    const elsewhere = far && far.scene_id !== this.store.scene()?.id;
    const players = Object.entries(LINK_PLAYERS) as [DndVttModels.Links.DndLinkPlayers, string][];
    const items: MenuItem[] = players.map(([choice, label]) => ({
      label,
      icon: choice === link.players ? 'radio_button_checked' : 'radio_button_unchecked',
      run: () => this.store.updateLink(link.id, { players: choice }),
    }));
    const placed = end.x !== null && end.y !== null;
    const move = () => this.moveEnd(link.id, end.side);
    items.push({ label: placed ? 'Move this end' : 'Place this end', icon: 'open_with', run: move });
    if (far && (far.x === null || far.y === null)) {
      items.push({ label: 'Place the far end', icon: 'add_location', run: () => this.moveEnd(link.id, far.side) });
    }
    if (far && linkFinished(link) && end.x !== null && end.y !== null) {
      const tile = cellId(end.x, end.y);
      for (const token of this.store.tokens().values()) {
        if (!footprint(token).includes(tile)) continue;
        const send = () => this.goThrough(token.id, link.id);
        items.push({ label: `Send ${token.name || 'the token'} ${far.description}`, icon: 'logout', run: send });
      }
    }
    if (far && elsewhere) {
      const scene = this.sceneNames().get(far.scene_id) ?? 'its scene';
      const go = () => this.sceneActions.open(far.scene_id);
      items.push({ label: `Go to the other end (${scene})`, icon: 'arrow_forward', run: go });
    }
    items.push({ label: 'Delete…', icon: 'delete', run: () => this.remove(link) });
    return { label: `${end.description} (scene link)`, icon: DND_LINK_ICON, items };
  }

  /** its ends with a tile on the scene shown */
  private endsHere(link: Link): LinkEnd[] {
    const sceneId = this.store.scene()?.id;
    return link.ends.filter((end) => end.scene_id === sceneId && end.x !== null && end.y !== null);
  }

  private endAt(cell: Cell): { link: Link; end: LinkEnd } | null {
    for (const link of this.store.links()) {
      const end = this.endsHere(link).find((e) => e.x === cell.x && e.y === cell.y);
      if (end) return { link, end };
    }
    return null;
  }

  private hoverOf(link: Link, end: LinkEnd): { name: string; description: string | null } {
    const note = this.note(link);
    const leads = this.leadsTo(link, end);
    return { name: end.description, description: [leads, note].filter(Boolean).join('. ') || null };
  }

  /** DMs: where it leads ("Leads to The Cellar: Upstairs"); players never learn the far scene */
  private leadsTo(link: Link, end: LinkEnd | null): string | null {
    if (!this.gm() || !end) return null;
    const far = otherEnd(link, end.side);
    if (!far) return null;
    const scene =
      far.scene_id === end.scene_id ? 'this scene' : (this.sceneNames().get(far.scene_id) ?? 'another scene');
    return `Leads to ${scene}: ${far.description}`;
  }

  /** what DMs see that players don't, and whether a move onto it goes through (for players, when it would) */
  private note(link: Link): string {
    const arrival = link.through_on_arrival ? 'Goes through on arrival' : '';
    if (!this.gm()) return link.players === 'usable' ? arrival : '';
    if (!linkFinished(link)) return 'Unfinished: its far end has no tile yet';
    return [link.players === 'shown' ? '' : LINK_PLAYERS[link.players], arrival].filter(Boolean).join('. ');
  }

  private firstEndMade(draft: DndVttNewLink, firstEnd: { sceneId: string; x: number; y: number }): void {
    this.cursor.set(null);
    this.clearPreview?.();
    this.placing.set({
      draft: null,
      linkId: null,
      firstEnd,
      end: 1,
      sceneId: draft.farSceneId,
      description: draft.farDescription,
    });
    const there = draft.farSceneId === firstEnd.sceneId ? '' : `, on ${this.sceneNames().get(draft.farSceneId)}`;
    void this.announcer.announce(
      `${draft.description} placed. Now its far end, ${draft.farDescription}${there}`,
      'polite',
    );
    if (draft.farSceneId !== firstEnd.sceneId) this.sceneActions.open(draft.farSceneId);
  }

  /** `link` as it was: an end with no tile yet was its far end, and placing it finished the link */
  private endPlaced(placing: Placing, link: Link): void {
    const near = otherEnd(link, placing.end);
    const finishing = link.ends.find((e) => e.side === placing.end)?.x === null;
    this.end(true);
    if (!finishing || !near) {
      void this.announcer.announce(`${placing.description} moved`, 'polite');
      return;
    }
    const message = `Made the scene link ${near.description} to ${placing.description}.`;
    const back = near.scene_id !== placing.sceneId;
    this.notifications
      .open({ message, state: 'success', actions: back ? [{ label: 'Go back' }] : undefined })
      .subscribe((used) => used === 'Go back' && this.sceneActions.open(near.scene_id));
  }

  private begin(placing: Placing): void {
    if (!this.placing()) this.toolBefore = this.store.tool();
    this.cursor.set(null);
    this.placing.set(placing);
    this.store.setTool(LINK_TOOL);
  }

  private end(restoreTool: boolean): void {
    this.clearPreview?.();
    this.placing.set(null);
    this.cursor.set(null);
    if (restoreTool && this.store.tool() === LINK_TOOL) {
      this.store.setTool(this.toolBefore === LINK_TOOL ? 'select' : this.toolBefore);
    }
  }
}

/** an end's id on the map: a link on one scene has both its ends there */
function endId(link: Link, side: Side): string {
  return `${link.id}:${side}`;
}
