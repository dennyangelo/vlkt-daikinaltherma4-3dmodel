import * as THREE from 'three';

export interface ProceduralTextureSet {
  powderCoatBump: THREE.CanvasTexture;
  powderCoatRoughnessMap: THREE.CanvasTexture;
  brushedMetalBump: THREE.CanvasTexture;
  evaporatorCoilColorMap: THREE.CanvasTexture;
  evaporatorCoilBumpMap: THREE.CanvasTexture;
  rubberFootBump: THREE.CanvasTexture;
  daikinBadgeMap: THREE.CanvasTexture;
  studioBackdropColorMap: THREE.CanvasTexture;
  floorContactShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fine outdoor weatherproof powder-coat micro-grain bump texture */
function createPowderCoatBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(size, size);
  const rand = mulberry32(4219);

  for (let i = 0; i < imgData.data.length; i += 4) {
    const v = Math.floor(114 + rand() * 28);
    imgData.data[i] = v;
    imgData.data[i + 1] = v;
    imgData.data[i + 2] = v;
    imgData.data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 5);
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/** Organic satin roughness variation across painted sheet-metal panels */
function createPowderCoatRoughnessTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#B8B8B8';
  ctx.fillRect(0, 0, size, size);

  const rand = mulberry32(7331);
  for (let i = 0; i < 40; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 45 + rand() * 85;
    const shade = Math.floor(165 + rand() * 32);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${shade},${shade},${shade},0.16)`);
    grad.addColorStop(1, `rgba(${shade},${shade},${shade},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/** Fine directional brushed steel texture for mounting brackets and fan hub */
function createBrushedMetalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  const rand = mulberry32(1309);
  for (let y = 0; y < size; y++) {
    const v = Math.floor(108 + rand() * 40);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 1);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Authentic Daikin Altherma 4 curved aluminum evaporator heat-exchanger coil texture
 * (hundreds of ultra-fine horizontal aluminum fins behind a subtle silver-grey protective wire mesh).
 */
function createEvaporatorCoilTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;

  const cCanvas = document.createElement('canvas');
  cCanvas.width = w;
  cCanvas.height = h;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = w;
  bCanvas.height = h;
  const bCtx = bCanvas.getContext('2d')!;

  // Base dark interior behind fins
  cCtx.fillStyle = '#4f555f';
  cCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#202020';
  bCtx.fillRect(0, 0, w, h);

  // Ultra-fine closely packed horizontal aluminum radiator fins
  for (let y = 0; y < h; y += 3) {
    cCtx.fillStyle = '#9ea6b2';
    cCtx.fillRect(0, y, w, 1.4);
    cCtx.fillStyle = '#383e47';
    cCtx.fillRect(0, y + 1.5, w, 1.5);

    bCtx.fillStyle = '#e8e8e8';
    bCtx.fillRect(0, y, w, 1.4);
    bCtx.fillStyle = '#282828';
    bCtx.fillRect(0, y + 1.5, w, 1.5);
  }

  // Subtle vertical evaporator copper/aluminum manifold columns visible behind fins
  for (let x = 24; x < w; x += 64) {
    cCtx.fillStyle = 'rgba(42, 46, 54, 0.42)';
    cCtx.fillRect(x, 0, 8, h);
  }

  // Outer protective wire mesh grid (as seen on the left curved side of Altherma 4 photo 3)
  cCtx.strokeStyle = 'rgba(195, 202, 212, 0.55)';
  cCtx.lineWidth = 2;
  bCtx.strokeStyle = '#ffffff';
  bCtx.lineWidth = 2.5;
  for (let x = 0; x < w; x += 24) {
    cCtx.beginPath();
    cCtx.moveTo(x, 0);
    cCtx.lineTo(x, h);
    cCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, h);
    bCtx.stroke();
  }
  for (let y = 0; y < h; y += 24) {
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.lineTo(w, y);
    cCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(w, y);
    bCtx.stroke();
  }

  const colorMap = new THREE.CanvasTexture(cCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(3.5, 4.0);
  colorMap.anisotropy = maxAnisotropy;
  colorMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3.5, 4.0);
  bumpMap.anisotropy = maxAnisotropy;
  bumpMap.needsUpdate = true;

  return { colorMap, bumpMap };
}

/** Recycled granulated EPDM rubber texture for heavy outdoor anti-vibration support feet */
function createRubberFootBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(5512);

  ctx.fillStyle = '#505050';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.0 + rand() * 2.2;
    const v = Math.floor(60 + rand() * 140);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, r, r);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 2);
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Authentic borderless black DAIKIN nameplate badge:
 * genuinely deep black plate (#08090c -> #050608, barely a whisper lighter than pitch-black grille)
 * with refined crisp brushed-grey DAIKIN prism & wordmark.
 */
function createDaikinBadgeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 264;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Genuinely black plate — only 2-3 RGB steps above #050608 grille black, zero grey washout!
  const plateGrad = ctx.createLinearGradient(0, 0, 0, height);
  plateGrad.addColorStop(0, '#090a0d');
  plateGrad.addColorStop(0.5, '#07080a');
  plateGrad.addColorStop(1, '#050608');
  ctx.fillStyle = plateGrad;
  ctx.fillRect(0, 0, width, height);

  // Daikin triangular prism mark (refined brushed dark-silver/white)
  const gx = 74;
  const gy = 50;
  const gs = 164;

  ctx.beginPath();
  ctx.moveTo(gx, gy);
  ctx.lineTo(gx + gs * 0.96, gy);
  ctx.lineTo(gx + gs * 0.44, gy + gs * 0.54);
  ctx.closePath();
  ctx.fillStyle = '#9aa3b0';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(gx, gy);
  ctx.lineTo(gx + gs * 0.44, gy + gs * 0.54);
  ctx.lineTo(gx, gy + gs);
  ctx.closePath();
  ctx.fillStyle = '#c8d0dc';
  ctx.fill();

  // Crisp refined DAIKIN wordmark directly on the black plate
  ctx.font = '800 158px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#c4ccd8';
  const letters = ['D', 'A', 'I', 'K', 'I', 'N'];
  let cx = gx + gs + 34;
  const cy = height * 0.53;
  for (const ch of letters) {
    ctx.fillText(ch, cx, cy);
    cx += ctx.measureText(ch).width + 13;
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/** Moody dark-obsidian studio cyclorama wall backdrop with soft architectural halo */
function createStudioBackdropColorTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const baseGrad = ctx.createLinearGradient(0, 0, 0, height);
  baseGrad.addColorStop(0, '#0c0f16');
  baseGrad.addColorStop(0.55, '#090b10');
  baseGrad.addColorStop(1, '#050609');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  const halo = ctx.createRadialGradient(
    width * 0.5,
    height * 0.52,
    24,
    width * 0.5,
    height * 0.54,
    width * 0.42,
  );
  halo.addColorStop(0, 'rgba(48, 58, 76, 0.55)');
  halo.addColorStop(0.5, 'rgba(22, 28, 40, 0.25)');
  halo.addColorStop(1, 'rgba(4, 5, 8, 0.55)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Grounded elliptical studio contact shadow directly under the Altherma 4 mounting feet */
function createFloorContactShadowTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, width, height);

  // Soft wide ambient shadow under cabinet footprint
  const outer = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    40,
    width * 0.5,
    height * 0.5,
    width * 0.46,
  );
  outer.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
  outer.addColorStop(0.55, 'rgba(0, 0, 0, 0.48)');
  outer.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = outer;
  ctx.fillRect(0, 0, width, height);

  // Tight dark contact patches directly underneath the left & right rubber support blocks
  for (const fx of [width * 0.28, width * 0.72]) {
    const footGrad = ctx.createRadialGradient(fx, height * 0.5, 10, fx, height * 0.5, 130);
    footGrad.addColorStop(0, 'rgba(0, 0, 0, 0.96)');
    footGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0.5)');
    footGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = footGrad;
    ctx.fillRect(fx - 140, height * 0.5 - 140, 280, 280);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 16);
  const powderCoatBump = createPowderCoatBumpTexture(maxAniso);
  const powderCoatRoughnessMap = createPowderCoatRoughnessTexture(maxAniso);
  const brushedMetalBump = createBrushedMetalTexture(maxAniso);
  const coil = createEvaporatorCoilTextures(maxAniso);
  const rubberFootBump = createRubberFootBumpTexture(maxAniso);
  const daikinBadgeMap = createDaikinBadgeTexture(maxAniso);
  const studioBackdropColorMap = createStudioBackdropColorTexture();
  const floorContactShadowMap = createFloorContactShadowTexture();

  return {
    powderCoatBump,
    powderCoatRoughnessMap,
    brushedMetalBump,
    evaporatorCoilColorMap: coil.colorMap,
    evaporatorCoilBumpMap: coil.bumpMap,
    rubberFootBump,
    daikinBadgeMap,
    studioBackdropColorMap,
    floorContactShadowMap,
    dispose: () => {
      powderCoatBump.dispose();
      powderCoatRoughnessMap.dispose();
      brushedMetalBump.dispose();
      coil.colorMap.dispose();
      coil.bumpMap.dispose();
      rubberFootBump.dispose();
      daikinBadgeMap.dispose();
      studioBackdropColorMap.dispose();
      floorContactShadowMap.dispose();
    },
  };
}
