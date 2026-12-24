import { BitmapText, Container, Sprite, Texture } from 'pixi.js';
import {
  Cell,
  VttBadge,
  VttBadgeView,
  VttScene,
  VttToken,
  VttTokenLayer,
  VttTokenLook,
  VttTokenMove,
} from '@ttrpg-ui/shared/vtt/models';
import { cellKey, floorCell, inBox } from '@ttrpg-ui/shared/vtt/util';
import { VTT_LAYER_Z, VttCanvasContext, VttLayer, VttTokenHandle } from '../canvas-api';
import { VttIcons } from '../render/icons';
import { loadImage, textureOf, VttImageError } from '../render/images';
import { drawBadges } from './token-badges';

/** White shapes and badge icons, tinted per token, shared by every token so they batch */
export interface VttTokenArt {
  disc: Texture;
  ring: Texture;
  emphasis: Texture;
  icons: VttIcons;
}

/** the GM layer's mark, at the top-left, drawn whatever the badge settings */
const HIDDEN_SHARE = 0.34;
const HIDDEN_ICON = 'visibility_off';

/** How far the image sits inside the ring, as a share of the token's size */
const IMAGE_INSET = 0.06;
const DRAG_Z = 1_000_000;
/** A dropped token waits this long for its new position to come back before it's put back */
const PIN_MS = 1500;

class TokenView {
  readonly root = new Container();
  readonly disc = new Sprite();
  readonly image = new Sprite();
  readonly ring = new Sprite();
  readonly emphasis = new Sprite();
  readonly select = new Sprite();
  readonly initials: BitmapText;
  readonly label: BitmapText;
  readonly badges = new Container();
  readonly hiddenBack = new Sprite();
  readonly hiddenMark = new Sprite();
  imageUrl: string | null = null;
  hasImage = false;
  look: VttTokenLook = { ring: null, badges: [], dim: false };

  constructor(
    public data: VttToken,
    font: string,
  ) {
    this.initials = new BitmapText({ text: '', style: { fontFamily: font, fontSize: 24 } });
    this.label = new BitmapText({ text: '', style: { fontFamily: font, fontSize: 16 } });
    this.initials.anchor.set(0.5);
    this.label.anchor.set(0.5, 0);
    this.root.cullable = true;
    this.root.addChild(
      this.select,
      this.emphasis,
      this.disc,
      this.image,
      this.ring,
      this.initials,
      this.badges,
      this.hiddenBack,
      this.hiddenMark,
      this.label,
    );
  }
}

/** Image textures by URL, shared by tokens with the same image, freed with the last one */
class TokenImages {
  private readonly entries = new Map<
    string,
    { users: number; texture: Texture | null; ready: Promise<Texture | null> }
  >();

  constructor(private readonly failed: (url: string, reason: string) => void) {}

  acquire(url: string, side: number): Promise<Texture | null> {
    let entry = this.entries.get(url);
    if (!entry) {
      const created: { users: number; texture: Texture | null; ready: Promise<Texture | null> } = {
        users: 0,
        texture: null,
        ready: Promise.resolve(null),
      };
      created.ready = loadImage(url, { maxPixels: side * side, maxSide: side })
        .then((image) => {
          const texture = textureOf(image.bitmap, true);
          if (created.users === 0) {
            texture.destroy(true);
            return null;
          }
          return (created.texture = texture);
        })
        .catch((error: unknown) => {
          this.failed(url, error instanceof VttImageError ? error.message : String(error));
          return null;
        });
      entry = created;
      this.entries.set(url, entry);
    }
    entry.users++;
    return entry.ready;
  }

  release(url: string): void {
    const entry = this.entries.get(url);
    if (!entry || --entry.users > 0) return;
    this.entries.delete(url);
    entry.texture?.destroy(true);
  }

  destroy(): void {
    for (const entry of this.entries.values()) {
      entry.users = 0;
      entry.texture?.destroy(true);
    }
    this.entries.clear();
  }
}

/** Synced by id; found under the pointer through a cell index rather than hit-testing */
export class VttTokensLayer implements VttLayer, VttTokenHandle {
  private readonly layers: Record<VttTokenLayer, Container> = {
    tokens: new Container({ zIndex: VTT_LAYER_Z.tokens, sortableChildren: true, eventMode: 'none' }),
    gm: new Container({ zIndex: VTT_LAYER_Z.gm, sortableChildren: true, eventMode: 'none' }),
  };
  private readonly views = new Map<string, TokenView>();
  private index = new Map<string, string[]>();
  private scene: VttScene | null = null;
  private selected: ReadonlySet<string> = new Set();
  private dragging: ReadonlySet<string> = new Set();
  private readonly pinned = new Map<string, ReturnType<typeof setTimeout>>();
  private badgeView: VttBadgeView = { mode: 'all', hiddenGroups: [], tokens: {} };
  private readonly images: TokenImages;

  constructor(
    private readonly ctx: VttCanvasContext,
    private readonly art: VttTokenArt,
  ) {
    const reported = new Set<string>();
    this.images = new TokenImages((url, reason) => {
      if (reported.has(url)) return;
      reported.add(url);
      ctx.problem(`A token image couldn't load. ${reason}`);
    });
  }

  attach(world: Container): void {
    world.addChild(this.layers.tokens, this.layers.gm);
  }

  setScene(scene: VttScene | null): void {
    const before = this.scene;
    this.scene = scene;
    if (!scene) return;
    // tokens are laid out in scene pixels: a new cell size, offset or grid moves every one
    const regrid =
      !before ||
      scene.cellPx !== before.cellPx ||
      scene.gridOffset.x !== before.gridOffset.x ||
      scene.gridOffset.y !== before.gridOffset.y ||
      scene.gridType !== before.gridType;
    if (!regrid) return;
    for (const view of this.views.values()) this.layout(view);
    this.reindex();
    this.ctx.invalidate();
  }

  setTokens(tokens: ReadonlyMap<string, VttToken>): void {
    let changed = false;
    for (const [id, token] of tokens) {
      const view = this.views.get(id);
      if (!view) {
        this.create(token);
        changed = true;
      } else if (view.data !== token) {
        this.update(view, token);
        changed = true;
      }
    }
    for (const [id, view] of this.views) {
      if (!tokens.has(id)) {
        this.remove(id, view);
        changed = true;
      }
    }
    if (changed) {
      this.reindex();
      this.ctx.invalidate();
    }
  }

  setSelected(tokenIds: readonly string[]): void {
    const before = this.selected;
    const after = new Set(tokenIds);
    this.selected = after;
    // only the ones that changed: a box over a crowd redraws those it took
    for (const id of new Set([...before, ...after])) {
      if (before.has(id) === after.has(id)) continue;
      const view = this.views.get(id);
      if (!view) continue;
      view.select.visible = after.has(id);
      // badges shown only on the selected tokens move with the selection
      if (this.badgeView.mode === 'selected') this.layout(view);
    }
    this.ctx.invalidate();
  }

  isSelected(tokenId: string): boolean {
    return this.selected.has(tokenId);
  }

  selectedTokens(): VttToken[] {
    return [...this.selected].flatMap((id) => this.views.get(id)?.data ?? []);
  }

  all(): VttToken[] {
    return [...this.views.values()].map((view) => view.data);
  }

  tokensInBox(from: Cell, to: Cell): VttToken[] {
    return inBox(
      [...this.views.values()].map((view) => view.data),
      from,
      to,
    );
  }

  setBadgeView(view: VttBadgeView): void {
    if (view === this.badgeView) return;
    this.badgeView = view;
    this.relayout();
  }

  tokenAt(cells: Cell): VttToken | null {
    const geometry = this.ctx.geometry();
    if (!geometry) return null;
    let best: TokenView | null = null;
    for (const id of this.index.get(cellKey(floorCell(cells))) ?? []) {
      const view = this.views.get(id);
      if (!view || !geometry.covers(view.data.cell, view.data.sizeCells, cells)) continue;
      if (!best || drawnAbove(view.data, best.data)) best = view;
    }
    return best?.data ?? null;
  }

  startDrag(tokenIds: readonly string[]): void {
    this.dragging = new Set(tokenIds);
    for (const id of tokenIds) {
      const view = this.views.get(id);
      if (!view) continue;
      this.unpin(id);
      view.root.zIndex = DRAG_Z;
    }
    this.ctx.invalidate();
  }
  dragTo(moves: readonly VttTokenMove[]): void {
    for (const move of moves) {
      const view = this.views.get(move.tokenId);
      if (view) this.place(view, move.cell);
    }
    this.ctx.invalidate();
  }
  endDrag(tokenIds: readonly string[], moved: boolean): void {
    this.dragging = new Set();
    for (const id of tokenIds) {
      const view = this.views.get(id);
      if (!view) continue;
      view.root.zIndex = zOf(view.data);
      if (!moved) {
        this.place(view, view.data.cell);
        continue;
      }
      // stays where it was dropped until the store's move (or the stream) gives it a new position
      this.pinned.set(
        id,
        // eslint-disable-next-line no-restricted-globals -- a dropped token's pin ends if no move arrives; cleared in destroy and unpin
        setTimeout(() => {
          this.pinned.delete(id);
          this.place(view, view.data.cell);
          this.ctx.invalidate();
        }, PIN_MS),
      );
    }
    this.ctx.invalidate();
  }
  destroy(): void {
    for (const timer of this.pinned.values()) clearTimeout(timer);
    this.pinned.clear();
    for (const [id, view] of this.views) this.remove(id, view);
    this.images.destroy();
    this.layers.tokens.destroy();
    this.layers.gm.destroy();
  }

  private create(token: VttToken): void {
    const view = new TokenView(token, this.ctx.labelFont);
    view.disc.texture = this.art.disc;
    view.ring.texture = this.art.ring;
    view.emphasis.texture = this.art.emphasis;
    view.hiddenBack.texture = this.art.disc;
    view.select.texture = this.art.ring;
    view.select.tint = this.ctx.theme.primary;
    view.select.visible = this.selected.has(token.id);
    this.views.set(token.id, view);
    this.layers[token.layer].addChild(view.root);
    this.layout(view);
  }

  private update(view: TokenView, token: VttToken): void {
    if (view.data.layer !== token.layer) this.layers[token.layer].addChild(view.root);
    view.data = token;
    this.unpin(token.id);
    this.layout(view);
  }

  private remove(id: string, view: TokenView): void {
    this.unpin(id);
    if (view.imageUrl) this.images.release(view.imageUrl);
    if (this.dragging.has(id)) {
      const rest = new Set(this.dragging);
      rest.delete(id);
      this.dragging = rest;
    }
    view.root.destroy({ children: true });
    this.views.delete(id);
  }

  private unpin(tokenId: string): void {
    const timer = this.pinned.get(tokenId);
    if (timer === undefined) return;
    clearTimeout(timer);
    this.pinned.delete(tokenId);
  }

  private place(view: TokenView, cell: Cell): void {
    const scene = this.scene;
    const geometry = this.ctx.geometry();
    if (!scene || !geometry) return;
    const size = view.data.sizeCells * scene.cellPx;
    const center = geometry.centerOf(scene, cell, view.data.sizeCells);
    view.root.position.set(center.x - size / 2, center.y - size / 2);
  }

  private layout(view: TokenView): void {
    const scene = this.scene;
    if (!scene) return;
    const token = view.data;
    const look = this.ctx.system.look(token);
    const { theme } = this.ctx;
    const size = token.sizeCells * scene.cellPx;
    view.look = look;
    if (!this.dragging.has(token.id) && !this.pinned.has(token.id)) this.place(view, token.cell);
    view.root.zIndex = this.dragging.has(token.id) ? DRAG_Z : zOf(token);
    view.root.alpha = look.dim ? 0.45 : token.layer === 'gm' ? 0.6 : 1;

    view.disc.setSize(size);
    view.disc.tint = theme.surface;
    view.disc.alpha = 0.9;
    view.disc.visible = !view.hasImage;
    view.ring.setSize(size);
    view.ring.visible = look.ring !== null;
    if (look.ring) view.ring.tint = theme[look.ring];
    view.select.setSize(size * 1.2);
    view.select.position.set(-size * 0.1);
    view.emphasis.visible = !!look.emphasis;
    if (look.emphasis) {
      view.emphasis.tint = theme[look.emphasis];
      view.emphasis.setSize(size * 1.16);
      view.emphasis.position.set(-size * 0.08);
    }

    this.setImage(view, token.imageUrl, size);
    this.fitImage(view, size);

    view.initials.text = initialsOf(token.name);
    view.initials.style.fontSize = size * 0.36;
    view.initials.position.set(size / 2);
    view.initials.visible = !view.hasImage && view.initials.text !== '';
    view.label.text = token.name;
    view.label.style.fontSize = Math.max(scene.cellPx * 0.22, 8);
    view.label.position.set(size / 2, size + scene.cellPx * 0.04);
    view.label.visible = token.name !== '';
    drawBadges(view.badges, this.shownBadges(token, look.badges), size, {
      theme: this.ctx.theme,
      icons: this.art.icons,
      labelFont: this.ctx.labelFont,
    });
    this.drawHidden(view, token.layer === 'gm' || !!look.hiddenMark, size);
  }

  private drawHidden(view: TokenView, hidden: boolean, size: number): void {
    const glyph = hidden ? this.art.icons.get(HIDDEN_ICON) : null;
    view.hiddenBack.visible = view.hiddenMark.visible = glyph !== null;
    if (!glyph) return;
    const side = size * HIDDEN_SHARE;
    // centered on the token's top-left edge, so it reads as a mark on the token, not on the map
    const center = side * 0.35;
    view.hiddenBack.tint = this.ctx.theme.surface;
    view.hiddenBack.anchor.set(0.5);
    view.hiddenBack.setSize(side);
    view.hiddenBack.position.set(center);
    view.hiddenMark.texture = glyph;
    view.hiddenMark.tint = this.ctx.theme.onSurface;
    view.hiddenMark.anchor.set(0.5);
    view.hiddenMark.setSize(side * 0.7);
    view.hiddenMark.position.set(center);
  }

  private shownBadges(token: VttToken, badges: VttBadge[]): VttBadge[] {
    const { mode, hiddenGroups, tokens } = this.badgeView;
    const pick = tokens[token.id];
    if (pick === 'hide' || (pick !== 'show' && mode === 'selected' && !this.selected.has(token.id))) return [];
    if (!hiddenGroups.length) return badges;
    return badges.filter((b) => !b.group || !hiddenGroups.includes(b.group));
  }

  private setImage(view: TokenView, url: string | null, size: number): void {
    if (url === view.imageUrl) return;
    if (view.imageUrl) this.images.release(view.imageUrl);
    view.imageUrl = url;
    view.hasImage = false;
    view.image.visible = false;
    if (!url) return;
    // about twice its size on screen at 100%, so zooming in stays sharp; a 1024 px portrait on a
    // 70 px token would be 4 MB of GPU memory, this is about 0.3 MB
    const side = Math.min(Math.max(Math.ceil(size * 2 * this.ctx.renderer.resolution), 64), 1024);
    void this.images.acquire(url, side).then((texture) => {
      if (view.root.destroyed || view.imageUrl !== url || !texture) return;
      view.image.texture = texture;
      view.hasImage = true;
      this.layout(view);
      this.ctx.invalidate();
    });
  }

  private fitImage(view: TokenView, size: number): void {
    view.image.visible = view.hasImage;
    if (!view.hasImage) return;
    const inner = size * (1 - 2 * IMAGE_INSET);
    const { width, height } = view.image.texture;
    const scale = inner / Math.max(width, height);
    view.image.setSize(width * scale, height * scale);
    view.image.position.set((size - width * scale) / 2, (size - height * scale) / 2);
  }

  /** For when the icon font arrives */
  relayout(): void {
    for (const view of this.views.values()) this.layout(view);
    this.ctx.invalidate();
  }

  private reindex(): void {
    const geometry = this.ctx.geometry();
    this.index = new Map();
    if (!geometry) return;
    for (const [id, view] of this.views) {
      for (const cell of geometry.footprint(view.data.cell, view.data.sizeCells)) {
        const key = cellKey(cell);
        const ids = this.index.get(key);
        if (ids) ids.push(id);
        else this.index.set(key, [id]);
      }
    }
  }
}

/** Smaller tokens draw over bigger ones, so a cat on a horse can still be picked up */
function zOf(token: VttToken): number {
  return -Math.round(token.sizeCells * 100);
}

function drawnAbove(token: VttToken, other: VttToken): boolean {
  if (token.layer !== other.layer) return token.layer === 'gm';
  return token.sizeCells < other.sizeCells;
}

/** "Goblin #3" → G3, "#3" → #3, "Rogue (test)" → R */
function initialsOf(name: string): string {
  const trimmed = name.trim();
  const number = /#(\d+)/.exec(trimmed)?.[1];
  const letters = trimmed
    .split(/\s+/)
    .filter((word) => /^\p{L}/u.test(word))
    .slice(0, number ? 1 : 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
  if (number) return letters ? letters + number : `#${number}`;
  return letters;
}
