import { BitmapText, Container, Sprite, Texture } from 'pixi.js';
import { VttBadge } from '@ttrpg-ui/shared/vtt/models';
import { VttIcons } from '../render/icons';
import { VttTheme } from '../render/theme';

/** Badge sizes, as a share of the token: a side tile, the corner icon (AC) */
const TILE_SHARE = 0.24;
const CORNER_SHARE = 0.38;
/** A tile's border and the gap between tiles, as a share of the tile */
const TILE_BORDER = 0.07;
const TILE_GAP = 0.08;

/** What the badges are drawn with: the canvas's theme and fonts */
export interface VttBadgeArt {
  theme: VttTheme;
  icons: VttIcons;
  labelFont: string;
}

/**
 * A token's badges into target (emptied first): bars along the bottom, one icon at the bottom-left
 * corner, the rest as tiles down the right side.
 */
export function drawBadges(target: Container, badges: readonly VttBadge[], size: number, art: VttBadgeArt): void {
  for (const child of target.removeChildren()) child.destroy();
  const { theme } = art;
  let barY = size * 0.86;
  const tile = size * TILE_SHARE;
  const gap = tile * TILE_GAP;
  const rows = Math.max(1, Math.floor((size + gap) / (tile + gap)));
  let tiles = 0;
  for (const badge of badges) {
    if (badge.kind === 'bar') {
      if (typeof badge.value !== 'number' || !badge.max) continue;
      const height = size * 0.08;
      const back = new Sprite({ texture: Texture.WHITE, tint: theme.surface, alpha: 0.85 });
      back.position.set(size * 0.1, barY);
      back.setSize(size * 0.8, height);
      const share = Math.min(Math.max(badge.value / badge.max, 0), 1);
      const fill = new Sprite({ texture: Texture.WHITE, tint: theme[badge.tone ?? 'ok'] });
      fill.position.set(size * 0.1, barY);
      fill.setSize(size * 0.8 * share, height);
      target.addChild(back, fill);
      const glyph = badge.icon ? art.icons.get(badge.icon) : null;
      if (glyph) {
        const icon = new Sprite({ texture: glyph, tint: theme.onSurface, anchor: 0.5 });
        icon.position.set(size / 2, barY + height / 2);
        icon.setSize(height * 1.8);
        target.addChild(icon);
      }
      barY -= size * 0.1;
    } else if (badge.slot === 'corner') {
      drawCorner(target, badge, size, art);
    } else {
      const x = size + gap * 2 + Math.floor(tiles / rows) * (tile + gap);
      const y = (tiles % rows) * (tile + gap);
      drawTile(target, badge, tile, x, y, art);
      tiles++;
    }
  }
}

/** Its glyph over a surface-colored outline of it, so it stands apart from the selection ring behind it */
function drawCorner(target: Container, badge: VttBadge, size: number, art: VttBadgeArt): void {
  const side = size * CORNER_SHARE;
  const centerX = side * 0.4;
  const centerY = size - side * 0.4;
  const glyph = badge.icon ? art.icons.get(badge.icon) : null;
  const outline = badge.icon ? art.icons.outline(badge.icon) : null;
  if (glyph) {
    if (outline) {
      const border = new Sprite({ texture: outline, tint: art.theme.surface, anchor: 0.5 });
      border.position.set(centerX, centerY);
      border.setSize(side);
      target.addChild(border);
    }
    const icon = new Sprite({ texture: glyph, tint: art.theme[badge.tone ?? 'primary'], anchor: 0.5 });
    icon.position.set(centerX, centerY);
    icon.setSize(side);
    target.addChild(icon);
  }
  const text = String(badge.value ?? '');
  if (text) target.addChild(label(text, side * 0.45, centerX, centerY, art));
}

/** A thin surface-colored border around the badge's tone, then its glyph or text */
function drawTile(target: Container, badge: VttBadge, side: number, x: number, y: number, art: VttBadgeArt): void {
  const { theme } = art;
  const border = Math.max(side * TILE_BORDER, 0.5);
  const frame = new Sprite({ texture: Texture.WHITE, tint: theme.surface });
  frame.position.set(x, y);
  frame.setSize(side);
  const fill = new Sprite({ texture: Texture.WHITE, tint: theme[badge.tone ?? 'neutral'] });
  fill.position.set(x + border, y + border);
  fill.setSize(side - border * 2);
  target.addChild(frame, fill);
  const glyph = badge.kind === 'icon' && badge.icon ? art.icons.get(badge.icon) : null;
  const text = String(badge.value ?? '');
  if (glyph) {
    const icon = new Sprite({ texture: glyph, tint: theme.surface, anchor: 0.5 });
    icon.position.set(x + side / 2, y + side / 2);
    icon.setSize(side * 0.78);
    target.addChild(icon);
    if (text) target.addChild(label(text, side * 0.42, x + side * 0.78, y + side * 0.78, art));
  } else if (text) {
    target.addChild(label(text, side * (text.length > 2 ? 0.42 : 0.55), x + side / 2, y + side / 2, art));
  }
}

function label(text: string, fontSize: number, centerX: number, centerY: number, art: VttBadgeArt): BitmapText {
  const bitmap = new BitmapText({ text, style: { fontFamily: art.labelFont, fontSize } });
  bitmap.anchor.set(0.5);
  bitmap.position.set(centerX, centerY);
  return bitmap;
}
