import * as THREE from 'three';
import { BadgeBounds, computeBadgeDimensions } from '../simulation/heatPumpKinematics';

export interface LoadedLogoAsset {
  texture: THREE.CanvasTexture;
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

/**
 * Converts a user-uploaded logo image (PNG, SVG, JPG, WebP) into a razor-sharp
 * CanvasTexture ready to sit on top of the front grille nameplate badge.
 */
export async function createCustomLogoTexture(
  file: File,
  maxAnisotropy: number,
): Promise<LoadedLogoAsset> {
  const img = await loadHtmlImageFromFile(file);
  const srcW = Math.max(1, img.naturalWidth || img.width || 512);
  const srcH = Math.max(1, img.naturalHeight || img.height || 512);

  const bounds = computeBadgeDimensions(srcW, srcH, 0.34, 0.11);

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
