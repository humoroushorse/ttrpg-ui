import { ImageSource, Texture } from 'pixi.js';

export interface VttImageLimits {
  /** Most pixels kept; bigger images are scaled down while decoding */
  maxPixels: number;
  /** Longest side kept */
  maxSide: number;
}

export interface VttLoadedImage {
  bitmap: ImageBitmap;
  /** The image's own size; the bitmap may be smaller */
  width: number;
  height: number;
}

/** Images over this aren't fetched to the end: a phone on mobile data shouldn't pull 200 MB */
const MAX_BYTES = 64 * 1024 * 1024;

export class VttImageError extends Error {}

/**
 * Fetches an image and decodes it within the limits. Cross-origin, without cookies or a referrer:
 * the table's URL (its campaign) isn't sent to the image's host. The host must allow CORS, or WebGL
 * can't use the pixels.
 */
export async function loadImage(url: string, limits: VttImageLimits, signal?: AbortSignal): Promise<VttLoadedImage> {
  const parsed = new URL(url, location.href);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new VttImageError('Only http(s) images.');
  let response: Response;
  try {
    response = await fetch(parsed, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new VttImageError(
      `Couldn't fetch ${parsed.host}: it's offline, or doesn't let other sites draw its images (CORS).`,
    );
  }
  if (!response.ok) throw new VttImageError(`${parsed.host} answered ${response.status}.`);
  if (Number(response.headers.get('Content-Length') ?? 0) > MAX_BYTES) {
    throw new VttImageError(`The image is over ${MAX_BYTES / 1024 / 1024} MB.`);
  }
  const blob = await response.blob();
  if (blob.size > MAX_BYTES) throw new VttImageError(`The image is over ${MAX_BYTES / 1024 / 1024} MB.`);
  const { width, height } = await imageSize(blob);
  const scale = Math.min(1, Math.sqrt(limits.maxPixels / (width * height)), limits.maxSide / Math.max(width, height));
  const resizeWidth = Math.max(1, Math.round(width * scale));
  const resizeHeight = Math.max(1, Math.round(height * scale));
  let bitmap: ImageBitmap;
  try {
    bitmap =
      scale < 1
        ? await createImageBitmap(blob, { resizeWidth, resizeHeight, resizeQuality: 'high' })
        : await createImageBitmap(blob);
  } catch {
    throw new VttImageError("This browser can't read that image.");
  }
  // a browser that ignores the resize options returns it full size
  if (bitmap.width > resizeWidth || bitmap.height > resizeHeight)
    bitmap = await shrink(bitmap, resizeWidth, resizeHeight);
  return { bitmap, width, height };
}

/** The size, through an <img>: it reads the header, and decodes the pixels only if it's drawn */
function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  const blobUrl = URL.createObjectURL(blob);
  const image = new Image();
  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new VttImageError("This browser can't read that image."));
    image.src = blobUrl;
  }).finally(() => URL.revokeObjectURL(blobUrl));
}

async function shrink(bitmap: ImageBitmap, width: number, height: number): Promise<ImageBitmap> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return bitmap;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return createImageBitmap(canvas);
}

/** Pieces no bigger than `maxSide` on a side, at their place in the bitmap; the bitmap is closed if split */
export async function splitImage(
  bitmap: ImageBitmap,
  maxSide: number,
): Promise<{ bitmap: ImageBitmap; x: number; y: number }[]> {
  if (bitmap.width <= maxSide && bitmap.height <= maxSide) return [{ bitmap, x: 0, y: 0 }];
  const pieces: Promise<{ bitmap: ImageBitmap; x: number; y: number }>[] = [];
  for (let y = 0; y < bitmap.height; y += maxSide) {
    for (let x = 0; x < bitmap.width; x += maxSide) {
      const width = Math.min(maxSide, bitmap.width - x);
      const height = Math.min(maxSide, bitmap.height - y);
      pieces.push(createImageBitmap(bitmap, x, y, width, height).then((b) => ({ bitmap: b, x, y })));
    }
  }
  const done = await Promise.all(pieces);
  bitmap.close();
  return done;
}

/** A texture for a bitmap; mipmaps keep it smooth zoomed out, for a third more memory */
export function textureOf(bitmap: ImageBitmap, mipmaps: boolean): Texture {
  return new Texture({
    source: new ImageSource({ resource: bitmap, autoGenerateMipmaps: mipmaps, scaleMode: 'linear' }),
  });
}

/** A white shape drawn once with the 2D canvas's antialiasing, tinted where used, so sprites batch */
export function shapeTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = ctx.strokeStyle = '#fff';
    draw(ctx, size);
  }
  return new Texture({ source: new ImageSource({ resource: canvas, autoGenerateMipmaps: true, scaleMode: 'linear' }) });
}
