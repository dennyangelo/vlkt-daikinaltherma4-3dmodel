import * as THREE from 'three';
import { BadgeBounds, clamp, computeBadgeDimensions } from '../simulation/heatPumpKinematics';

export interface LoadedLogoAsset {
  texture: THREE.CanvasTexture;
  bounds: BadgeBounds;
}

export interface LoadedStickerSource {
  image: HTMLImageElement;
  bounds: BadgeBounds;
}

function loadHtmlImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Afbeelding kon niet worden geladen'));
    };
    img.src = objectUrl;
  });
}

function traceRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rRaw: number,
): void {
  const r = clamp(rRaw, 0, Math.min(w, h) * 0.5);
  ctx.beginPath();
  if (r <= 0.5) {
    ctx.rect(x, y, w, h);
    ctx.closePath();
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Converts a user-uploaded logo image (PNG, SVG, JPG, WebP) into a razor-sharp
 * CanvasTexture ready to sit on top of the front grille nameplate badge.
 */
export async function createCustomLogoTexture(
  file: File,
  maxAnisotropy: number,
  maxWidth = 0.34,
  maxHeight = 0.11,
): Promise<LoadedLogoAsset> {
  const img = await loadHtmlImageFromFile(file);
  const srcW = Math.max(1, img.naturalWidth || img.width || 512);
  const srcH = Math.max(1, img.naturalHeight || img.height || 512);

  const bounds = computeBadgeDimensions(srcW, srcH, maxWidth, maxHeight);

  const aspect = srcW / srcH;
  const maxDim = 1024;
  const padRatio = 0.06;
  const contentW = aspect >= 1 ? maxDim : Math.max(128, Math.round(maxDim * aspect));
  const contentH = aspect >= 1 ? Math.max(128, Math.round(maxDim / aspect)) : maxDim;
  const padX = Math.round(contentW * padRatio);
  const padY = Math.round(contentH * padRatio);

  const canvas = document.createElement('canvas');
  canvas.width = contentW + padX * 2;
  canvas.height = contentH + padY * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context niet beschikbaar');
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, padX, padY, contentW, contentH);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(maxAnisotropy, 16);
  texture.needsUpdate = true;

  return { texture, bounds };
}

/**
 * Decodes a user-uploaded sticker image once and computes generous fitted bounds for the open
 * right-side panel zone directly above the lower-right service cover plate.
 */
export async function loadSideStickerSource(file: File): Promise<LoadedStickerSource> {
  const image = await loadHtmlImageFromFile(file);
  const srcW = Math.max(1, image.naturalWidth || image.width || 512);
  const srcH = Math.max(1, image.naturalHeight || image.height || 512);
  // Generous balanced fit centered in the 0.70 x 1.13 open steel zone above the lower-right cover plate
  const bounds = computeBadgeDimensions(srcW, srcH, 0.54, 0.52);
  return { image, bounds };
}

/**
 * Renders a photorealistic die-cut laminated outdoor vinyl decal CanvasTexture from a decoded image:
 * - True smooth rounded corners (cornerRadiusPct 0..50%)
 * - Soft feathered contact shadow around the die-cut vinyl silhouette grounding it onto the painted steel
 * - Subtle top-edge laminated vinyl catchlight & bottom cut-edge thickness shadow lip
 * - Delicate laminated satin sheen integration so it never looks like a flat digital paste
 */
export function renderVinylStickerTexture(
  image: HTMLImageElement,
  maxAnisotropy: number,
  cornerRadiusPct: number,
): THREE.CanvasTexture {
  const srcW = Math.max(1, image.naturalWidth || image.width || 512);
  const srcH = Math.max(1, image.naturalHeight || image.height || 512);
  const aspect = srcW / srcH;

  const maxDim = 1024;
  const contentW = aspect >= 1 ? maxDim : Math.max(192, Math.round(maxDim * aspect));
  const contentH = aspect >= 1 ? Math.max(192, Math.round(maxDim / aspect)) : maxDim;

  // Small bleed margin reserved exclusively for the soft exterior contact shadow around the vinyl cut edge
  const shadowPad = 18;
  const canvas = document.createElement('canvas');
  canvas.width = contentW + shadowPad * 2;
  canvas.height = contentH + shadowPad * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context niet beschikbaar');
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const rx = shadowPad;
  const ry = shadowPad;
  const radiusPx = (clamp(cornerRadiusPct, 0, 50) / 100) * Math.min(contentW, contentH);

  // 1. Subtle die-cut vinyl contact shadow directly underneath the rounded sticker edge (grounds it on the steel!)
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.46)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 4;
  traceRoundedRectPath(ctx, rx, ry, contentW, contentH, radiusPx);
  ctx.fillStyle = 'rgba(10, 12, 16, 0.25)';
  ctx.fill();
  ctx.restore();

  // Clear interior shadow bleed so transparent PNG artwork stays crisp inside the rounded decal boundary
  ctx.save();
  traceRoundedRectPath(ctx, rx, ry, contentW, contentH, radiusPx);
  ctx.clip();
  ctx.clearRect(rx, ry, contentW, contentH);

  // 2. Draw full-bleed fitted user artwork cleanly inside the rounded vinyl contour
  ctx.drawImage(image, rx, ry, contentW, contentH);

  // 3. Ultra-subtle realistic outdoor laminated vinyl edge bevel (catches overhead studio key light!)
  //    Top micro-highlight + bottom cut-edge micro-shading
  const edgeGrad = ctx.createLinearGradient(0, ry, 0, ry + contentH);
  edgeGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.09)');
  edgeGrad.addColorStop(0.06, 'rgba(255, 255, 255, 0.0)');
  edgeGrad.addColorStop(0.93, 'rgba(0, 0, 0, 0.0)');
  edgeGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.14)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(rx, ry, contentW, contentH);

  // Delicate inner vinyl cut-edge specular rim
  traceRoundedRectPath(ctx, rx + 1.5, ry + 1.5, contentW - 3, contentH - 3, Math.max(0, radiusPx - 1.5));
  const rimGrad = ctx.createLinearGradient(0, ry, 0, ry + contentH);
  rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  rimGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.05)');
  rimGrad.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(maxAnisotropy, 16);
  texture.needsUpdate = true;
  return texture;
}
