import * as THREE from 'three';

export interface ProceduralTextureSet {
  powderCoatBump: THREE.CanvasTexture;
  powderCoatRoughnessMap: THREE.CanvasTexture;
  brushedMetalBump: THREE.CanvasTexture;
  evaporatorCoilColorMap: THREE.CanvasTexture;
  evaporatorCoilBumpMap: THREE.CanvasTexture;
  rubberFootBump: THREE.CanvasTexture;
  daikinBadgeMap: THREE.CanvasTexture;
  recessedBayAOMap: THREE.CanvasTexture;
  studioFloorColorMap: THREE.CanvasTexture;
  studioFloorRoughnessMap: THREE.CanvasTexture;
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

/** Organic satin metallic roughness variation across stamped painted sheet-metal panels */
function createPowderCoatRoughnessTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#bababa';
  ctx.fillRect(0, 0, size, size);

  const rand = mulberry32(7331);
  // Fine brushed rolled-steel horizontal sheen bands
  for (let y = 0; y < size; y += 2) {
    const band = Math.floor(170 + rand() * 40);
    ctx.fillStyle = `rgba(${band},${band},${band},0.26)`;
    ctx.fillRect(0, y, size, 2);
  }
  // Organic satin powder-coat tonal clouds so large side/top panels never look CG-flat
  for (let i = 0; i < 85; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 32 + rand() * 105;
    const shade = Math.floor(132 + rand() * 94);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${shade},${shade},${shade},0.28)`);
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

/** Fine directional brushed steel texture for mounting brackets and stamped details */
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
 * Photorealistic, moire-free curved aluminum evaporator heat-exchanger coil texture (1024x1024):
 * soft anti-aliased horizontal micro-louver aluminum fins, internal depth shading, subtle vertical
 * collector manifold shadows, and a delicate protective screen without harsh shimmering stripes.
 */
function createEvaporatorCoilTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 1024;

  const cCanvas = document.createElement('canvas');
  cCanvas.width = w;
  cCanvas.height = h;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = w;
  bCanvas.height = h;
  const bCtx = bCanvas.getContext('2d')!;

  // Smooth satin aluminum base with subtle top/bottom recessed chassis AO gradient
  const baseGrad = cCtx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0.0, '#464d57');
  baseGrad.addColorStop(0.08, '#78808d');
  baseGrad.addColorStop(0.5, '#868f9c');
  baseGrad.addColorStop(0.92, '#747c89');
  baseGrad.addColorStop(1.0, '#3e444e');
  cCtx.fillStyle = baseGrad;
  cCtx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, w, h);

  // Soft anti-aliased closely packed horizontal aluminum radiator fins (gentle contrast prevents moire)
  const rand = mulberry32(8421);
  for (let y = 0; y < h; y += 6) {
    const jitter = Math.floor((rand() - 0.5) * 14);
    const bright = Math.min(205, 166 + jitter);
    const dark = Math.max(58, 86 + jitter);
    cCtx.fillStyle = `rgb(${bright},${bright + 4},${bright + 9})`;
    cCtx.fillRect(0, y, w, 2.8);
    cCtx.fillStyle = `rgb(${dark},${dark + 3},${dark + 7})`;
    cCtx.fillRect(0, y + 2.8, w, 3.2);

    bCtx.fillStyle = '#c4c4c4';
    bCtx.fillRect(0, y, w, 2.8);
    bCtx.fillStyle = '#484848';
    bCtx.fillRect(0, y + 2.8, w, 3.2);
  }

  // Subtle internal vertical heat-exchanger tube columns softly recessed behind the aluminum fins
  for (let x = 36; x < w; x += 96) {
    const colGrad = cCtx.createLinearGradient(x - 10, 0, x + 10, 0);
    colGrad.addColorStop(0, 'rgba(34, 38, 46, 0)');
    colGrad.addColorStop(0.5, 'rgba(28, 32, 40, 0.36)');
    colGrad.addColorStop(1, 'rgba(34, 38, 46, 0)');
    cCtx.fillStyle = colGrad;
    cCtx.fillRect(x - 10, 0, 20, h);
  }

  // Delicate outer protective powder-coated wire screen (soft alpha so it never aliases into jittering white bars)
  cCtx.strokeStyle = 'rgba(182, 190, 202, 0.32)';
  cCtx.lineWidth = 2.4;
  bCtx.strokeStyle = 'rgba(230, 230, 230, 0.65)';
  bCtx.lineWidth = 2.4;

  for (let x = 0; x < w; x += 48) {
    cCtx.beginPath();
    cCtx.moveTo(x, 0);
    cCtx.lineTo(x, h);
    cCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, h);
    bCtx.stroke();
  }
  for (let y = 0; y < h; y += 48) {
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.lineTo(w, y);
    cCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(w, y);
    bCtx.stroke();
  }

  // Soft edge crevice shadow along left/right frame borders
  const leftEdge = cCtx.createLinearGradient(0, 0, 42, 0);
  leftEdge.addColorStop(0, 'rgba(12, 15, 20, 0.62)');
  leftEdge.addColorStop(1, 'rgba(12, 15, 20, 0)');
  cCtx.fillStyle = leftEdge;
  cCtx.fillRect(0, 0, 42, h);

  const colorMap = new THREE.CanvasTexture(cCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;
  colorMap.repeat.set(2.4, 1.0);
  colorMap.generateMipmaps = true;
  colorMap.minFilter = THREE.LinearMipmapLinearFilter;
  colorMap.anisotropy = maxAnisotropy;
  colorMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.repeat.set(2.4, 1.0);
  bumpMap.generateMipmaps = true;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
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
 * Authentic molded dark-charcoal/black DAIKIN nameplate badge:
 * subtle injection-molded top bevel catchlight, deep underside edge, fine satin grain,
 * and crisp brushed silver-grey DAIKIN prism & wordmark (lit naturally by 3D studio shadows).
 */
function createDaikinBadgeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 264;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Rich molded dark charcoal-black base matching the surrounding front louver slats
  const plateGrad = ctx.createLinearGradient(0, 0, 0, height);
  plateGrad.addColorStop(0, '#181c23');
  plateGrad.addColorStop(0.14, '#11141a');
  plateGrad.addColorStop(0.85, '#0b0d12');
  plateGrad.addColorStop(1, '#06070a');
  ctx.fillStyle = plateGrad;
  ctx.fillRect(0, 0, width, height);

  // Ultra-subtle molded top edge catchlight & recessed bottom shadow lip (gives 3D physical thickness)
  ctx.fillStyle = 'rgba(220, 232, 250, 0.11)';
  ctx.fillRect(0, 0, width, 6);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.fillRect(0, height - 10, width, 10);

  // Subtle horizontal brushed micro-texture across the nameplate
  const rand = mulberry32(9911);
  for (let y = 8; y < height - 12; y += 3) {
    const alpha = 0.015 + rand() * 0.022;
    ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
    ctx.fillRect(0, y, width, 1);
  }

  // Daikin triangular prism mark (crisp brushed silver-grey with subtle metallic depth)
  const gx = 74;
  const gy = 50;
  const gs = 164;

  ctx.beginPath();
  ctx.moveTo(gx, gy);
  ctx.lineTo(gx + gs * 0.96, gy);
  ctx.lineTo(gx + gs * 0.44, gy + gs * 0.54);
  ctx.closePath();
  ctx.fillStyle = '#a4aebc';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(gx, gy);
  ctx.lineTo(gx + gs * 0.44, gy + gs * 0.54);
  ctx.lineTo(gx, gy + gs);
  ctx.closePath();
  ctx.fillStyle = '#d8e0ec';
  ctx.fill();

  // Crisp refined DAIKIN wordmark with subtle engraved shadow underneath
  ctx.font = '800 158px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textBaseline = 'middle';
  const letters = ['D', 'A', 'I', 'K', 'I', 'N'];
  const cy = height * 0.53;

  let cxShadow = gx + gs + 34;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  for (const ch of letters) {
    ctx.fillText(ch, cxShadow, cy + 4);
    cxShadow += ctx.measureText(ch).width + 13;
  }

  let cx = gx + gs + 34;
  const textGrad = ctx.createLinearGradient(0, height * 0.2, 0, height * 0.82);
  textGrad.addColorStop(0, '#e2e8f2');
  textGrad.addColorStop(0.55, '#c4cdd9');
  textGrad.addColorStop(1, '#9ca6b5');
  ctx.fillStyle = textGrad;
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

/**
 * Procedural Ambient Occlusion & subtle molded-plastic grain texture for the recessed square fan bay
 * (darkens the 4 inside step corners + Venturi shroud perimeter so the recessed black plastic has real photographic depth).
 */
function createRecessedBayAOTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d4d8df';
  ctx.fillRect(0, 0, size, size);

  const rand = mulberry32(3104);
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(185 + rand() * 45);
    ctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
    ctx.fillRect(x, y, 2, 2);
  }

  const topAO = ctx.createLinearGradient(0, 0, 0, size * 0.24);
  topAO.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  topAO.addColorStop(0.45, 'rgba(0, 0, 0, 0.34)');
  topAO.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = topAO;
  ctx.fillRect(0, 0, size, size * 0.24);

  const botAO = ctx.createLinearGradient(0, size, 0, size * 0.82);
  botAO.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  botAO.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = botAO;
  ctx.fillRect(0, size * 0.82, size, size * 0.18);

  const leftAO = ctx.createLinearGradient(0, 0, size * 0.16, 0);
  leftAO.addColorStop(0, 'rgba(0, 0, 0, 0.68)');
  leftAO.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = leftAO;
  ctx.fillRect(0, 0, size * 0.16, size);

  const rightAO = ctx.createLinearGradient(size, 0, size * 0.8, 0);
  rightAO.addColorStop(0, 'rgba(0, 0, 0, 0.74)');
  rightAO.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rightAO;
  ctx.fillRect(size * 0.8, 0, size * 0.2, size);

  const ringAO = ctx.createRadialGradient(
    size * 0.5,
    size * 0.52,
    size * 0.39,
    size * 0.5,
    size * 0.52,
    size * 0.52,
  );
  ringAO.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
  ringAO.addColorStop(0.45, 'rgba(0, 0, 0, 0.16)');
  ringAO.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = ringAO;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Subtle dark architectural poured-concrete / mineral slate studio floor textures
 * (breaks up flat uniform CG ground sheen during low-angle cinematic camera sweeps).
 */
function createStudioFloorTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  cCtx.fillStyle = '#0c0f15';
  cCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#b4b4b4';
  rCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(6047);
  // Subtle mineral concrete clouds
  for (let i = 0; i < 95; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 28 + rand() * 88;
    const tone = Math.floor(11 + rand() * 14);
    const cGrad = cCtx.createRadialGradient(x, y, 0, x, y, rad);
    cGrad.addColorStop(0, `rgba(${tone},${tone + 2},${tone + 6},0.28)`);
    cGrad.addColorStop(1, `rgba(${tone},${tone + 2},${tone + 6},0)`);
    cCtx.fillStyle = cGrad;
    cCtx.beginPath();
    cCtx.arc(x, y, rad, 0, Math.PI * 2);
    cCtx.fill();

    const rShade = Math.floor(126 + rand() * 98);
    const rGrad = rCtx.createRadialGradient(x, y, 0, x, y, rad);
    rGrad.addColorStop(0, `rgba(${rShade},${rShade},${rShade},0.34)`);
    rGrad.addColorStop(1, `rgba(${rShade},${rShade},${rShade},0)`);
    rCtx.fillStyle = rGrad;
    rCtx.beginPath();
    rCtx.arc(x, y, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Fine mineral grain speckles
  for (let i = 0; i < 4500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(14 + rand() * 14);
    cCtx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.18)`;
    cCtx.fillRect(x, y, 1.5, 1.5);
  }

  const colorMap = new THREE.CanvasTexture(cCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(9, 9);
  colorMap.anisotropy = maxAnisotropy;
  colorMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(9, 9);
  roughnessMap.anisotropy = maxAnisotropy;
  roughnessMap.needsUpdate = true;

  return { colorMap, roughnessMap };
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
  const recessedBayAOMap = createRecessedBayAOTexture(maxAniso);
  const studioFloor = createStudioFloorTextures(maxAniso);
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
    recessedBayAOMap,
    studioFloorColorMap: studioFloor.colorMap,
    studioFloorRoughnessMap: studioFloor.roughnessMap,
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
      recessedBayAOMap.dispose();
      studioFloor.colorMap.dispose();
      studioFloor.roughnessMap.dispose();
      studioBackdropColorMap.dispose();
      floorContactShadowMap.dispose();
    },
  };
}
