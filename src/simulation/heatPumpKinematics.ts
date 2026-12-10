export type FanSpeedPreset = 'laag' | 'normaal' | 'turbo';
export type AirflowVisibilityPreset = 'subtiel' | 'normaal' | 'sterk';
export type CameraPreset = 'cinema' | 'idle' | 'hero' | 'front' | 'side' | 'right' | 'fan';

export interface HeatPumpControlTarget {
  isRunning: boolean;
  fanSpeed: FanSpeedPreset;
  airflowLevel: AirflowVisibilityPreset;
}

export interface HeatPumpSimState {
  /** Smoothly damped 0..1 power/spin factor (handles realistic fan inertia on start/stop) */
  spinFactor: number;
  /** Current normalized airflow intensity 0..1.6 */
  windStrength: number;
  /** Continuous axial fan rotation angle in radians (counter-clockwise looking from front) */
  fanAngleRad: number;
  /** Current estimated RPM for UI/physics coherence */
  rpm: number;
  /** Simulation elapsed seconds */
  elapsed: number;
}

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface BadgeBounds {
  width: number;
  height: number;
}

export interface LogoTransform {
  /** Horizontal placement percentage along front grille (0 = left, 50 = center, 100 = right) */
  xPct: number;
  /** Vertical placement percentage along front grille (0 = bottom, 100 = top) */
  yPct: number;
  /** Scale multiplier (0.5 .. 2.4) */
  scale: number;
}

export interface BadgePlacement {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type VinylFinishPreset = 'mat' | 'satijn' | 'glans';

export interface SideStickerTransform extends LogoTransform {
  /** Corner rounding percentage (0 = sharp square corners .. 50 = full pill/circle) */
  cornerRadiusPct: number;
  /** Physical laminated vinyl surface sheen preset */
  vinylFinish: VinylFinishPreset;
}

export interface SideStickerPlacement {
  z: number;
  y: number;
  width: number;
  height: number;
}

/** Default top-center placement tucked cleanly into row 2 of the top brick band (matching reference photo) */
export const DEFAULT_LOGO_TRANSFORM: LogoTransform = {
  xPct: 49.6,
  yPct: 95.8,
  scale: 1.0,
};

/** Default right-side vinyl sticker placement: centered & fitted directly above the lower-right cover plate */
export const DEFAULT_SIDE_STICKER_TRANSFORM: SideStickerTransform = {
  xPct: 50,
  yPct: 35,
  scale: 1.0,
  cornerRadiusPct: 12,
  vinylFinish: 'satijn',
};

export interface StudioLightSettings {
  /** Overall studio light intensity multiplier (0.35 .. 2.0, default 1.0) */
  lightIntensity: number;
  /** Floor & cast shadow intensity (0 = off .. 1.0 = full studio shadow, default 0.78) */
  shadowStrength: number;
}

export const DEFAULT_STUDIO_LIGHT_SETTINGS: StudioLightSettings = {
  lightIntensity: 1.0,
  shadowStrength: 0.78,
};

export interface CabinetColorPreset {
  id: string;
  label: string;
  hex: string;
}

/**
 * Authentic Daikin Altherma 4 exterior cabinet finishes (front louver grille & interior stay deep black):
 * - IJzergrijs (default): Authentic metallic gunmetal/iron outer frame, top cap & side panels + deep black front grille
 * - Antraciet: Darker graphite metallic frame
 * - Zwart: Full obsidian-black metallic frame
 * - Zilver: Brushed satin silver-aluminum frame
 */
export const CABINET_COLOR_PRESETS: CabinetColorPreset[] = [
  { id: 'ijzergrijs', label: 'IJzergrijs', hex: '#454a54' },
  { id: 'antraciet', label: 'Antraciet', hex: '#262a33' },
  { id: 'zwart', label: 'Zwart', hex: '#0b0d11' },
  { id: 'zilver', label: 'Zilver', hex: '#8b93a0' },
];

export interface CabinetFinishPalette {
  casingHex: string;
  topCapHex: string;
  frameLipHex: string;
  grilleHex: string;
  isLight: boolean;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  specularIntensity: number;
  envMapIntensity: number;
}

export interface StudioLightingRig {
  exposure: number;
  hemiIntensity: number;
  hemiSkyHex: string;
  hemiGroundHex: string;
  keyIntensity: number;
  keyColorHex: string;
  keyPos: [number, number, number];
  rimIntensity: number;
  rimColorHex: string;
  rightKickerIntensity: number;
  rightKickerColorHex: string;
  frontFillIntensity: number;
  softboxIntensity: number;
  warmGlowScale: number;
}

export const FAN_SPEED_MULTIPLIER: Record<FanSpeedPreset, number> = {
  laag: 0.56,
  normaal: 1.0,
  turbo: 1.55,
};

export const FAN_TARGET_RPM: Record<FanSpeedPreset, number> = {
  laag: 360,
  normaal: 620,
  turbo: 940,
};

export const AIRFLOW_LEVEL_MULTIPLIER: Record<AirflowVisibilityPreset, number> = {
  subtiel: 0.55,
  normaal: 1.0,
  sterk: 1.48,
};

/**
 * Exact Daikin Altherma 4 H outdoor heat pump proportions (~1270 x 990 x 460 mm, scaled ~1 unit = 48.8 cm).
 * Origin Y = 0 sits at the exact bottom of the anti-vibration rubber feet (flush on studio floor).
 * Shared as single source of truth between 3D geometry, camera framing, and swirling orange airflow.
 */
export const HP_DIMS = {
  width: 2.6,
  height: 2.02,
  depth: 0.94,
  /** Grounded height of beveled black support feet + compact black U-brackets beneath cabinet bottom */
  feetHeight: 0.19,
  /** Cabinet bottom Y in local space (sits solidly atop the black feet & brackets) */
  cabinetBottomY: 0.19,
  /** Cabinet vertical center Y */
  cabinetCenterY: 0.19 + 2.02 / 2, // 1.20
  /** Split line between left grille section (~65.2%) and right solid louvered compressor section (~34.8%) */
  dividerX: 2.6 * (0.652 - 0.5), // +0.3952
  /** Exact center of the circular axial fan inside the recessed square fan bay (u = 0.352, v = 0.455) */
  fanCenterX: -0.385,
  fanCenterY: 0.19 + 2.02 * 0.455, // 1.1091
  fanRadius: 0.705,
  fanHubRadius: 0.196,
  /** Front face Z of the horizontal black louver slats */
  frontGrilleZ: 0.94 / 2 - 0.015, // 0.455
} as const;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * Math.max(0, dt)));
}

export function normalizeHexColor(raw: string, fallback = '#14171d'): string {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toLowerCase()}`;
  }
  return fallback;
}

export function computeColorLuminance(hexRaw: string): number {
  const hex = normalizeHexColor(hexRaw);
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function scaleHexBrightness(hex: string, factor: number, add = 0): string {
  const n = normalizeHexColor(hex);
  const r = clamp(Math.round(parseInt(n.slice(1, 3), 16) * factor + add), 0, 255);
  const g = clamp(Math.round(parseInt(n.slice(3, 5), 16) * factor + add), 0, 255);
  const b = clamp(Math.round(parseInt(n.slice(5, 7), 16) * factor + add), 0, 255);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function lerpHexColor(hexA: string, hexB: string, tRaw: number): string {
  const t = clamp(tRaw, 0, 1);
  const a = normalizeHexColor(hexA);
  const b = normalizeHexColor(hexB);
  const ar = parseInt(a.slice(1, 3), 16);
  const ag = parseInt(a.slice(3, 5), 16);
  const ab = parseInt(a.slice(5, 7), 16);
  const br = parseInt(b.slice(1, 3), 16);
  const bg = parseInt(b.slice(3, 5), 16);
  const bb = parseInt(b.slice(5, 7), 16);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

/**
 * Computes physically accurate metallic powder-coated PBR finish parameters:
 * - Default Altherma 4 uses authentic metallic gunmetal/iron-grey outer frame, top cap & side panels (#454a54)
 *   contrasted crisply against the deep black front louver grille (#06080b) and matte black plastic fan bay.
 * - High metalness (~0.74), organic satin roughness breakup, clearcoat bevel sheen, and high-contrast
 *   dark studio reflections make the outer frame read as real painted/anodized iron metal.
 */
export function computeCabinetFinishPalette(hexRaw: string): CabinetFinishPalette {
  const inputHex = normalizeHexColor(hexRaw, '#454a54');
  const lum = computeColorLuminance(inputHex);
  const isLight = lum > 0.52;
  const isDeepDark = lum < 0.14;

  const casingHex = isLight ? scaleHexBrightness(inputHex, 0.84) : inputHex;
  const topCapHex = isLight
    ? scaleHexBrightness(inputHex, 0.9)
    : isDeepDark
      ? scaleHexBrightness(inputHex, 1.06, 2)
      : scaleHexBrightness(inputHex, 1.08, 4);
  const frameLipHex = isLight
    ? scaleHexBrightness(inputHex, 0.92)
    : isDeepDark
      ? scaleHexBrightness(inputHex, 1.12, 3)
      : scaleHexBrightness(inputHex, 1.12, 5);

  return {
    casingHex,
    topCapHex,
    frameLipHex,
    grilleHex: '#06080b',
    isLight,
    metalness: isDeepDark ? 0.68 : isLight ? 0.82 : 0.74,
    roughness: isDeepDark ? 0.44 : isLight ? 0.34 : 0.36,
    clearcoat: isDeepDark ? 0.34 : isLight ? 0.22 : 0.26,
    clearcoatRoughness: isDeepDark ? 0.26 : 0.25,
    specularIntensity: isDeepDark ? 0.9 : 0.94,
    envMapIntensity: isDeepDark ? 1.25 : isLight ? 1.15 : 1.24,
  };
}

/**
 * Calibrates the studio lighting rig with high-contrast overhead-grazing key light, crisp architectural
 * rim lights, and dual studio softbox strips (ZERO flat camera-side flood on dark & iron-grey frames)
 * so the metallic iron outer shell gleams naturally while the black front grille stays deep & rich.
 */
export function computeStudioLightingForCabinet(
  hexRaw: string,
  lightIntensityRaw = 1.0,
): StudioLightingRig {
  const lum = computeColorLuminance(hexRaw);
  const t = smoothstep(0.08, 0.65, lum);
  const mix = (a: number, b: number) => a + (b - a) * t;
  const scale = clamp(lightIntensityRaw, 0.35, 2.0);
  const frontFillMix = smoothstep(0.38, 0.68, lum);

  return {
    exposure: mix(1.06, 0.96) * (0.86 + 0.14 * scale),
    hemiIntensity: mix(0.12, 0.22) * scale,
    hemiSkyHex: lerpHexColor('#849ec2', '#d2ddf0', t),
    hemiGroundHex: lerpHexColor('#050609', '#141820', t),
    // Sculptural 3/4 overhead-right studio key light (56° elevation) casts crisp real shadows from louvers,
    // square inham ledges, DAIKIN badge & rotor blades across the recessed dark plastic bay!
    keyIntensity: mix(2.55, 1.45) * scale,
    keyColorHex: lerpHexColor('#f3f7ff', '#fcfaf6', t),
    keyPos: [2.7, 5.1, 2.15],
    // Crisp left-rear rim highlights curved silver aluminum coil fins & left metallic pillar
    rimIntensity: mix(2.85, 1.35) * scale,
    rimColorHex: lerpHexColor('#c8dfff', '#d4e2f6', t),
    // Right-rear architectural kicker sweeps metallic light gradient across the right side panel
    rightKickerIntensity: mix(2.2, 1.05) * scale,
    rightKickerColorHex: lerpHexColor('#e2eeff', '#ecf2fc', t),
    // ZERO flat frontal light behind the camera on dark & gunmetal-iron finishes (keeps front grille deep black!)
    frontFillIntensity: frontFillMix * 0.16 * scale,
    softboxIntensity: mix(2.15, 1.15) * scale,
    warmGlowScale: mix(1.05, 0.78),
  };
}

/**
 * Fits an uploaded custom logo image proportionally inside the front grille badge plaque zone.
 */
export function computeBadgeDimensions(
  imageWidth: number,
  imageHeight: number,
  maxWidth = 0.34,
  maxHeight = 0.11,
): BadgeBounds {
  if (!Number.isFinite(imageWidth) || !Number.isFinite(imageHeight) || imageWidth <= 0 || imageHeight <= 0) {
    return { width: 0.26, height: 0.072 };
  }
  const aspect = imageWidth / imageHeight;
  const maxAspect = maxWidth / maxHeight;
  if (aspect >= maxAspect) {
    return { width: maxWidth, height: maxWidth / aspect };
  }
  return { width: maxHeight * aspect, height: maxHeight };
}

/**
 * Computes exact (x, y, width, height) for the badge mounted proudly ON TOP OF the front louver grille,
 * clamped safely inside the front black louver frame so it never overflows the cabinet edges.
 */
export function computeGrilleBadgePlacement(
  baseBounds: BadgeBounds,
  transform: LogoTransform,
): BadgePlacement {
  const safeScale = clamp(transform.scale, 0.5, 2.4);
  const innerW = HP_DIMS.width - 0.14;
  const innerH = HP_DIMS.height - 0.14;

  const width = clamp(baseBounds.width * safeScale, 0.1, innerW * 0.65);
  const height = clamp(baseBounds.height * safeScale, 0.04, innerH * 0.45);

  const minX = -innerW / 2 + width / 2 + 0.03;
  const maxX = innerW / 2 - width / 2 - 0.03;
  const minY = HP_DIMS.cabinetBottomY + 0.07 + height / 2;
  const maxY = HP_DIMS.cabinetBottomY + HP_DIMS.height - 0.07 - height / 2;

  const tx = clamp(transform.xPct, 0, 100) / 100;
  const ty = clamp(transform.yPct, 0, 100) / 100;

  return {
    x: minX + tx * Math.max(0, maxX - minX),
    y: minY + ty * Math.max(0, maxY - minY),
    width,
    height,
  };
}

/**
 * Computes exact (z, y, width, height) for a user-uploaded vinyl sticker mounted cleanly on the
 * right stamped sheet-metal panel STRICTLY ABOVE the compact lower-right service valve cover plate
 * (z in [-0.405 .. +0.295], y in [0.695 .. 2.115]), allowing generous downward travel while staying cleanly clear.
 */
export function computeSideStickerPlacement(
  baseBounds: BadgeBounds,
  transform: LogoTransform,
): SideStickerPlacement {
  const safeScale = clamp(transform.scale, 0.35, 1.85);
  // Open stamped right panel zone strictly above servicePlateMesh (top ~0.684) & inside rightMainMesh Z seams
  const panelFrontZ = HP_DIMS.depth / 2 - 0.175; // +0.295 (clear of front vertical seam at +0.319)
  const panelRearZ = -HP_DIMS.depth / 2 + 0.065; // -0.405 (clear of rear vertical seam at -0.432)
  const panelSpanZ = panelFrontZ - panelRearZ; // 0.70

  const zoneBotY = HP_DIMS.cabinetBottomY + 0.505; // 0.695 (cleanly clears compact service cover top ~0.684)
  const zoneTopY = HP_DIMS.cabinetBottomY + HP_DIMS.height - 0.095; // 2.115 (clear of top cap)
  const zoneSpanY = zoneTopY - zoneBotY; // 1.42

  const maxAllowedW = panelSpanZ - 0.03;
  const maxAllowedH = zoneSpanY - 0.04;
  const rawW = baseBounds.width * safeScale;
  const rawH = baseBounds.height * safeScale;
  // Preserve exact uploaded aspect ratio even when scaled up against the panel boundary!
  const fitRatio = Math.min(1, maxAllowedW / Math.max(0.001, rawW), maxAllowedH / Math.max(0.001, rawH));
  const width = Math.max(0.08, rawW * fitRatio);
  const height = Math.max(0.06, rawH * fitRatio);

  // Looking at the right side from +X, left-to-right runs from +Z (front) toward -Z (rear)
  const maxZ = panelFrontZ - width / 2 - 0.015;
  const minZ = panelRearZ + width / 2 + 0.015;
  const minY = zoneBotY + height / 2 + 0.005;
  const maxY = zoneTopY - height / 2 - 0.015;

  const tx = clamp(transform.xPct, 0, 100) / 100;
  const ty = clamp(transform.yPct, 0, 100) / 100;

  return {
    z: maxZ - tx * Math.max(0, maxZ - minZ),
    y: minY + ty * Math.max(0, maxY - minY),
    width,
    height,
  };
}

/**
 * Computes angular velocity (rad/s) for the axial fan propeller.
 */
export function computeFanAngularVelocity(
  spinFactor: number,
  fanSpeed: FanSpeedPreset,
): number {
  const gate = smoothstep(0.01, 1.0, spinFactor);
  // Smooth nonlinear ramp so blades visibly accelerate from slow startup turns into full selected RPM
  return Math.pow(gate, 1.35) * 7.2 * FAN_SPEED_MULTIPLIER[fanSpeed];
}

/**
 * Generates physically grounded 3D swirling helical airflow points emerging straight out of the
 * circular axial fan aperture in +Z, expanding gently as a conical jet with subtle swirl imparted
 * by the rotating 3-blade propeller.
 */
export function computeFanWindCurvePoints(
  streamIndex: number,
  totalStreams: number,
  spinFactorRaw: number,
  windStrengthRaw: number,
  timeSec: number,
): Vec3Tuple[] {
  const spin = clamp(spinFactorRaw, 0, 1);
  const strength = clamp(windStrengthRaw, 0.05, 2.0);

  const ringCount = totalStreams <= 1 ? 1 : totalStreams;
  const baseAngle = (streamIndex / ringCount) * Math.PI * 2;
  const radialBand = streamIndex % 2 === 0 ? 0.52 : 0.84;
  const startRadius = HP_DIMS.fanRadius * radialBand * (0.72 + 0.28 * spin);

  const reach = (1.65 + strength * 0.78) * (0.2 + 0.8 * Math.pow(spin, 0.85));
  const radialExpand = (0.24 + strength * 0.16) * spin;

  const swirlTurns = (0.48 + strength * 0.16) * spin;
  const flowPhase = timeSec * (0.85 + strength * 0.55) + streamIndex * 1.17;
  const waveAmp = (0.045 + strength * 0.024) * spin;

  const points: Vec3Tuple[] = [];
  const controlCount = 10;

  for (let i = 0; i < controlCount; i++) {
    const t = i / (controlCount - 1);
    const z = HP_DIMS.frontGrilleZ - 0.04 + t * reach;

    const angle = baseAngle + Math.pow(t, 0.88) * swirlTurns * Math.PI * 0.9 + timeSec * 0.28;
    const radius = startRadius + radialExpand * Math.pow(t, 1.15);

    const freeAir = smoothstep(0.14, 0.82, t);
    const waveR = Math.sin(t * Math.PI * 2.1 - flowPhase) * waveAmp * freeAir;
    const slightBuoyancyY = Math.pow(t, 2.1) * (0.14 * spin);

    const x = HP_DIMS.fanCenterX + Math.cos(angle) * (radius + waveR);
    const y = HP_DIMS.fanCenterY + Math.sin(angle) * (radius + waveR) + slightBuoyancyY;

    points.push({ x, y, z });
  }

  return points;
}

export interface IdleCameraPose {
  position: Vec3Tuple;
  target: Vec3Tuple;
}

export type CinematicShotId =
  | 'low-hero'
  | 'coil-sweep'
  | 'fan-macro'
  | 'inham-parallax'
  | 'right-sticker'
  | 'right-architect'
  | 'front-catalog';

export interface CinematicFrame {
  shotIndex: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  shotId: CinematicShotId;
  shotProgress: number;
  position: Vec3Tuple;
  target: Vec3Tuple;
  fov: number;
  rollRad: number;
  cutFadeBlack: number;
}

export const CINEMA_LOOP_DURATION_SEC = 56;

interface CinemaKeyframe {
  pos: Vec3Tuple;
  target: Vec3Tuple;
  fov: number;
  rollRad: number;
}

function catmullRomScalar(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Film-grade 56-second commercial cinematography reel (7 seamlessly connected architectural shots):
 * Flows along a natural studio motion-control arc with zero rushed cross-pans:
 *   0: Low-angle heroic front-left establishing shot ->
 *   1: Sweeping left-flank curved brushed-aluminum evaporator coil reveal ->
 *   2: Dramatic telephoto push-in onto recessed square fan bay, 3-notched rotor hub & DAIKIN badge ->
 *   3: Low oblique parallax glide across louver planes showcasing the 4cm stepped square inham & shadows ->
 *   4: Dedicated right-side beauty pass showcasing the stamped right steel panel, cover plate & vinyl sticker ->
 *   5: Elevated front-right 3/4 metallic pull-out catching the top cap & front-right bevel ->
 *   6: Symmetrical architectural wide front pull-back looping seamlessly back to shot 0.
 */
export function computeCinematicSequenceFrame(elapsedSec: number): CinematicFrame {
  const safeT =
    ((elapsedSec % CINEMA_LOOP_DURATION_SEC) + CINEMA_LOOP_DURATION_SEC) % CINEMA_LOOP_DURATION_SEC;
  const normalized = safeT / CINEMA_LOOP_DURATION_SEC;

  const centerY = HP_DIMS.cabinetCenterY - 0.04;

  const keyframes: CinemaKeyframe[] = [
    // 0: Low-angle heroic front-left establishing shot (grounded black feet + iron frame + swirling orange jet)
    {
      pos: { x: -3.25, y: 1.04, z: 4.35 },
      target: { x: -0.06, y: centerY - 0.06, z: 0.28 },
      fov: 33.5,
      rollRad: -0.005,
    },
    // 1: Sweeping left-flank reveal catching the rounded metallic corner pillar & brushed silver evaporator coil
    {
      pos: { x: -3.85, y: 1.56, z: 2.95 },
      target: { x: -0.14, y: centerY + 0.02, z: 0.12 },
      fov: 32.0,
      rollRad: -0.006,
    },
    // 2: Dramatic telephoto push-in onto the recessed square fan bay, 3-notched rotor hub & molded DAIKIN badge
    {
      pos: { x: -1.48, y: 1.28, z: 2.72 },
      target: { x: HP_DIMS.fanCenterX + 0.08, y: HP_DIMS.fanCenterY + 0.08, z: 0.36 },
      fov: 27.5,
      rollRad: -0.004,
    },
    // 3: Low oblique parallax glide across the louver planes showing the stepped 3D square inham & crisp shadows
    {
      pos: { x: 1.15, y: 1.12, z: 3.25 },
      target: { x: -0.08, y: centerY + 0.02, z: 0.36 },
      fov: 30.0,
      rollRad: 0.002,
    },
    // 4: Dedicated right-side commercial hero pass showcasing stamped right panel, cover plate & vinyl sticker clearly
    {
      pos: { x: 4.35, y: 1.42, z: 1.22 },
      target: { x: 0.98, y: centerY + 0.02, z: -0.05 },
      fov: 30.2,
      rollRad: 0.004,
    },
    // 5: Elevated front-right 3/4 metallic pull-out connecting right-side sticker pass back to front elevation
    {
      pos: { x: 3.25, y: 1.78, z: 3.85 },
      target: { x: 0.14, y: centerY - 0.02, z: 0.14 },
      fov: 32.2,
      rollRad: 0.006,
    },
    // 6: Architectural front elevation pull-back (catalog symmetry & warm airflow cone)
    {
      pos: { x: 0.12, y: 1.44, z: 5.1 },
      target: { x: 0.0, y: centerY, z: 0.22 },
      fov: 34.2,
      rollRad: 0.002,
    },
  ];

  const count = keyframes.length;
  const scaled = normalized * count;
  const segIdx = Math.floor(scaled) % count;
  const rawU = scaled - Math.floor(scaled);
  // Subtle filmic pace modulation (lingers gently at hero keyframes, including the right-side sticker reveal!)
  const u = rawU - (0.085 * Math.sin(rawU * Math.PI * 2)) / (Math.PI * 2);

  const k0 = keyframes[(segIdx - 1 + count) % count];
  const k1 = keyframes[segIdx];
  const k2 = keyframes[(segIdx + 1) % count];
  const k3 = keyframes[(segIdx + 2) % count];

  const breathX = Math.sin(normalized * Math.PI * 6) * 0.014;
  const breathY = Math.cos(normalized * Math.PI * 4) * 0.01;

  const position: Vec3Tuple = {
    x: catmullRomScalar(k0.pos.x, k1.pos.x, k2.pos.x, k3.pos.x, u) + breathX,
    y: Math.max(0.78, catmullRomScalar(k0.pos.y, k1.pos.y, k2.pos.y, k3.pos.y, u) + breathY),
    z: Math.max(0.85, catmullRomScalar(k0.pos.z, k1.pos.z, k2.pos.z, k3.pos.z, u)),
  };

  const target: Vec3Tuple = {
    x: catmullRomScalar(k0.target.x, k1.target.x, k2.target.x, k3.target.x, u),
    y: catmullRomScalar(k0.target.y, k1.target.y, k2.target.y, k3.target.y, u),
    z: catmullRomScalar(k0.target.z, k1.target.z, k2.target.z, k3.target.z, u),
  };

  const fov = clamp(catmullRomScalar(k0.fov, k1.fov, k2.fov, k3.fov, u), 26.5, 35.5);
  const rollRad = clamp(catmullRomScalar(k0.rollRad, k1.rollRad, k2.rollRad, k3.rollRad, u), -0.01, 0.01);

  const shotIds: CinematicShotId[] = [
    'low-hero',
    'coil-sweep',
    'fan-macro',
    'inham-parallax',
    'right-sticker',
    'right-architect',
    'front-catalog',
  ];

  return {
    shotIndex: segIdx as 0 | 1 | 2 | 3 | 4 | 5 | 6,
    shotId: shotIds[segIdx],
    shotProgress: rawU,
    position,
    target,
    fov,
    rollRad,
    cutFadeBlack: 0,
  };
}

/**
 * Calm pendulum showcase orbit sweeping gracefully across the front of the Altherma 4 unit.
 */
export function computeIdleShowcaseCamera(elapsedSec: number): IdleCameraPose {
  const cycleSpeed = 0.32;
  const sweep = -Math.cos(elapsedSec * cycleSpeed);
  const rightProgress = (sweep + 1) * 0.5;

  const targetX = -0.18 + rightProgress * 0.3;
  const targetY = HP_DIMS.cabinetCenterY - 0.04;
  const targetZ = 0.22;

  const radius = 5.15 + Math.sin(rightProgress * Math.PI) * 0.25;
  const yawRad = -0.62 + rightProgress * 1.24;
  const elevationY = 1.48 + Math.sin(rightProgress * Math.PI) * 0.14;

  return {
    position: {
      x: targetX + Math.sin(yawRad) * radius,
      y: elevationY,
      z: targetZ + Math.cos(yawRad) * radius,
    },
    target: {
      x: targetX,
      y: targetY,
      z: targetZ,
    },
  };
}

export function createInitialHeatPumpSimState(startSpin = 0.85): HeatPumpSimState {
  const spin = clamp(startSpin, 0, 1);
  return {
    spinFactor: spin,
    windStrength: spin,
    fanAngleRad: 0.4,
    rpm: Math.round(spin * FAN_TARGET_RPM.normaal),
    elapsed: 0,
  };
}

/**
 * Pure simulation step updating axial fan inertia, RPM, rotation angle, and orange airflow strength.
 */
export function stepHeatPumpSimulation(
  state: HeatPumpSimState,
  target: HeatPumpControlTarget,
  rawDt: number,
): HeatPumpSimState {
  const dt = clamp(rawDt, 0, 0.2);

  const desiredSpin = target.isRunning ? 1 : 0;
  // Realistic soft-start inverter acceleration from 0 up to target speed, and smooth coast-down
  const spinLambda = desiredSpin > state.spinFactor ? 1.48 : 1.15;
  const nextSpin = damp(state.spinFactor, desiredSpin, spinLambda, dt);
  const settledSpin = nextSpin < 0.002 && desiredSpin === 0 ? 0 : nextSpin;

  const desiredWind =
    smoothstep(0.1, 0.94, settledSpin) *
    FAN_SPEED_MULTIPLIER[target.fanSpeed] *
    AIRFLOW_LEVEL_MULTIPLIER[target.airflowLevel];
  const windLambda = desiredWind > state.windStrength ? 1.85 : 1.55;
  const nextWind = damp(state.windStrength, desiredWind, windLambda, dt);

  const angularVel = computeFanAngularVelocity(settledSpin, target.fanSpeed);
  const nextFanAngle = (state.fanAngleRad + angularVel * dt) % (Math.PI * 2);

  const targetRpm = settledSpin * FAN_TARGET_RPM[target.fanSpeed];
  const nextRpm = Math.round(damp(state.rpm, targetRpm, 2.5, dt));

  return {
    spinFactor: settledSpin,
    windStrength: nextWind,
    fanAngleRad: nextFanAngle,
    rpm: nextRpm,
    elapsed: state.elapsed + dt,
  };
}
