import * as THREE from 'three';
import {
  BadgeBounds,
  CABINET_COLOR_PRESETS,
  computeCabinetFinishPalette,
  computeGrilleBadgePlacement,
  computeSideStickerPlacement,
  DEFAULT_LOGO_TRANSFORM,
  DEFAULT_SIDE_STICKER_TRANSFORM,
  HP_DIMS,
  LogoTransform,
  SideStickerTransform,
  VinylFinishPreset,
} from '../simulation/heatPumpKinematics';
import { ProceduralTextureSet } from './textures';

export interface HeatPumpModelHandle {
  root: THREE.Group;
  applyState: (fanAngleRad: number, spinFactor: number, windStrength: number) => void;
  setFinishColor: (hexColor: string) => void;
  setLogo: (texture: THREE.Texture | null, bounds?: BadgeBounds) => void;
  setLogoTransform: (transform: LogoTransform) => void;
  setSideSticker: (texture: THREE.Texture | null, bounds?: BadgeBounds) => void;
  setSideStickerTransform: (transform: SideStickerTransform) => void;
  dispose: () => void;
}

/**
 * Builds a single sculpted aerodynamic swept sickle fan blade (custom BufferGeometry)
 * matching the signature Daikin Altherma 4 low-noise 3-blade axial propeller.
 * Extends radially along +X from rInner to rOuter, with realistic airfoil twist & forward sweep.
 */
function createSweptFanBladeGeometry(
  rInner: number,
  rOuter: number,
): THREE.BufferGeometry {
  const radialSegs = 26;
  const chordSegs = 14;
  const cols = chordSegs + 1;
  const rows = radialSegs + 1;

  const positions = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const indices: number[] = [];

  for (let r = 0; r <= radialSegs; r++) {
    const u = r / radialSegs; // 0 = hub root, 1 = outer blade tip
    const radius = rInner + u * (rOuter - rInner);

    // Authentic Daikin Altherma 4 ultra-broad swept sickle paddles (~84 deg span, narrow gaps between blades)
    const tipRound = Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (u - 0.88) / 0.12), 2.2)), 0.36);
    const rootFlare = 0.58 + 0.42 * Math.sin(Math.min(1, u * 1.4) * (Math.PI / 2));
    const chordArc = (0.72 + 0.74 * rootFlare) * tipRound; // massive sweeping paddle chord

    // Forward-swept scimitar centerline curving smoothly toward outer shroud edge
    const sweepCenterAngle = 0.38 * Math.pow(u, 1.36) - 0.06 * u;

    // Realistic shallow axial blade pitch (~15 deg hub -> ~7.5 deg wide tip) so broad blades stay compact axially and NEVER clip the grille
    const pitchRad = 0.26 - u * 0.13;

    // Gentle molded airfoil camber across wide paddle chord
    const camberAmp = 0.012 * Math.sin(u * Math.PI);

    for (let c = 0; c <= chordSegs; c++) {
      const v = c / chordSegs; // 0 = trailing edge, 1 = leading edge
      const chordSigned = (v - 0.5) * 2; // -1 .. +1
      const theta = sweepCenterAngle + chordSigned * (chordArc * 0.5);

      const x = Math.cos(theta) * radius;
      const y = Math.sin(theta) * radius;

      // Blade axial depth strictly bounded within [-0.058 .. +0.058] so it stays cleanly inside the Venturi shroud behind the slats
      const localChordLen = chordSigned * (chordArc * 0.5 * radius);
      const camber = (1 - chordSigned * chordSigned) * camberAmp;
      const z = Math.max(-0.058, Math.min(0.058, localChordLen * Math.sin(pitchRad) + camber));

      const vi = (r * cols + c) * 3;
      positions[vi + 0] = x;
      positions[vi + 1] = y;
      positions[vi + 2] = z;

      const uvi = (r * cols + c) * 2;
      uvs[uvi + 0] = u;
      uvs[uvi + 1] = v;
    }

    if (r < radialSegs) {
      for (let c = 0; c < chordSegs; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = (r + 1) * cols + c;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates the top/bottom horizontal plate profile of the Altherma 4 cabinet (in XZ plane, extruded along Y),
 * featuring the signature generous rounded rear-left corner wrapping around the curved aluminum coil.
 */
function createCabinetHorizontalPlateShape(width: number, depth: number): THREE.Shape {
  const hw = width / 2;
  const hd = depth / 2;
  const rRearLeft = 0.24; // Signature curved rear-left heat-exchanger bend (photo 3)
  const rSmall = 0.032;

  const shape = new THREE.Shape();
  // Start at front-left (+Z in 2D shape maps via rotateX(PI/2) -> keep coordinates explicit!)
  // Let shape X = world X, shape Y = world -Z so rotateX(-PI/2) maps (x, y) -> (x, 0, -y)
  // Front edge is at y = -hd (world z = +hd), Rear edge is at y = +hd (world z = -hd)
  shape.moveTo(-hw + rSmall, -hd);
  shape.lineTo(hw - rSmall, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + rSmall);
  shape.lineTo(hw, hd - rSmall);
  shape.quadraticCurveTo(hw, hd, hw - rSmall, hd);
  shape.lineTo(-hw + rRearLeft, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - rRearLeft);
  shape.lineTo(-hw, -hd + rSmall);
  shape.quadraticCurveTo(-hw, -hd, -hw + rSmall, -hd);
  return shape;
}

/**
 * Builds the continuous curved aluminum evaporator coil surface wrapping smoothly along the
 * left side (-X), around the rounded rear-left bend, and across the back (-Z) of the cabinet.
 */
function createCurvedEvaporatorCoilGeometry(
  width: number,
  height: number,
  depth: number,
): THREE.BufferGeometry {
  const hw = width / 2 - 0.014;
  const hd = depth / 2 - 0.014;
  const rCurve = 0.23;
  const frontStopZ = hd - 0.14; // Stops cleanly behind the front-left vertical metal pillar

  const pts: { x: number; z: number }[] = [];

  // 1. Left straight side going backward (-Z)
  pts.push({ x: -hw, z: frontStopZ });
  pts.push({ x: -hw, z: -hd + rCurve });

  // 2. Smooth quarter-circle rear-left corner arc
  const arcSegs = 18;
  for (let i = 1; i <= arcSegs; i++) {
    const a = Math.PI - (i / arcSegs) * (Math.PI / 2); // PI (-X) -> PI/2 (-Z)
    const x = -hw + rCurve + Math.cos(a) * rCurve;
    const z = -hd + rCurve - Math.sin(a) * rCurve;
    pts.push({ x, z });
  }

  // 3. Rear straight stretch across back of heat pump (toward right compressor bay)
  pts.push({ x: hw - 0.26, z: -hd });

  // Compute cumulative arc length for distortion-free UV mapping
  const lengths: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < pts.length; i++) {
    totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    lengths.push(totalLen);
  }

  const cols = pts.length;
  const positions = new Float32Array(cols * 2 * 3);
  const uvs = new Float32Array(cols * 2 * 2);
  const indices: number[] = [];

  const yBottom = -height / 2 + 0.025;
  const yTop = height / 2 - 0.025;

  for (let c = 0; c < cols; c++) {
    const u = lengths[c] / Math.max(0.001, totalLen);
    // Bottom row
    const bIdx = c * 3;
    positions[bIdx + 0] = pts[c].x;
    positions[bIdx + 1] = yBottom;
    positions[bIdx + 2] = pts[c].z;
    uvs[c * 2 + 0] = u;
    uvs[c * 2 + 1] = 0;

    // Top row
    const tIdx = (cols + c) * 3;
    positions[tIdx + 0] = pts[c].x;
    positions[tIdx + 1] = yTop;
    positions[tIdx + 2] = pts[c].z;
    uvs[(cols + c) * 2 + 0] = u;
    uvs[(cols + c) * 2 + 1] = 1;
  }

  for (let c = 0; c < cols - 1; c++) {
    const a = c;
    const b = c + 1;
    const d = cols + c;
    const e = cols + c + 1;
    // Outward-facing winding (-X left side and -Z back side)
    indices.push(a, d, b, b, d, e);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an authentic, high-craft procedural 3D model of the Daikin Altherma 4 H outdoor heat pump unit
 * matching the 3 user reference photos:
 * - Freestanding satin gunmetal/silver sheet-metal cabinet on heavy EPDM rubber anti-vibration blocks + steel brackets
 * - Curved left-to-rear aluminum evaporator heat-exchanger coil with protective wire grid
 * - Iconic recessed matte-black horizontal louver front grille (~65% open circular fan grille + ~35% solid right ribs)
 * - Staggered brick-rib top header band with brushed-aluminum DAIKIN nameplate badge
 * - Sculpted circular Venturi bell-mouth fan shroud housing a rotating 3-blade swept axial propeller & stepped motor hub
 * - Subtle warm amber interior back-glow responding live to fan operation
 */
export function buildDaikinAltherma4Model(textures: ProceduralTextureSet): HeatPumpModelHandle {
  const root = new THREE.Group();
  root.name = 'DaikinAltherma4HeatPump';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const initialPalette = computeCabinetFinishPalette(CABINET_COLOR_PRESETS[0].hex);

  // 1. Primary metallic powder-coated sheet-metal cabinet casing (satin reflective obsidian steel)
  const casingMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initialPalette.casingHex),
      metalness: initialPalette.metalness,
      roughness: initialPalette.roughness,
      roughnessMap: textures.powderCoatRoughnessMap,
      clearcoat: initialPalette.clearcoat,
      clearcoatRoughness: initialPalette.clearcoatRoughness,
      specularIntensity: initialPalette.specularIntensity,
      envMapIntensity: initialPalette.envMapIntensity,
      bumpMap: textures.powderCoatBump,
      bumpScale: 0.0014,
    }),
  );

  // 2. Front perimeter bezel frame, overhanging top cap & bottom tray — brushed satin metallic edge sheen
  const frameLipMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initialPalette.frameLipHex),
      metalness: initialPalette.metalness,
      roughness: Math.max(0.24, initialPalette.roughness - 0.04),
      roughnessMap: textures.powderCoatRoughnessMap,
      clearcoat: initialPalette.clearcoat,
      clearcoatRoughness: initialPalette.clearcoatRoughness,
      specularIntensity: initialPalette.specularIntensity,
      envMapIntensity: initialPalette.envMapIntensity * 1.05,
      bumpMap: textures.powderCoatBump,
      bumpScale: 0.0011,
    }),
  );

  // 3. Outer front horizontal METAL louver grille & vertical divider (powder-coated dark iron/steel)
  const frontMetalGrilleMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initialPalette.grilleHex),
      metalness: 0.58,
      roughness: 0.34,
      clearcoat: 0.28,
      clearcoatRoughness: 0.26,
      specularIntensity: 0.86,
      envMapIntensity: 1.15,
      bumpMap: textures.powderCoatBump,
      bumpScale: 0.0009,
    }),
  );

  // 3b. Sculpted matte-satin molded dark-charcoal ABS/PP PLASTIC behind the front metal grille
  //     (toned #13171e instead of flat #000 so real directional louver & inham shadows read with crisp photographic depth!)
  const innerPlasticMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x13171e,
      metalness: 0.03,
      roughness: 0.58,
      clearcoat: 0.03,
      clearcoatRoughness: 0.52,
      specularIntensity: 0.34,
      envMapIntensity: 0.3,
      bumpMap: textures.powderCoatBump,
      bumpScale: 0.0008,
    }),
  );

  // 3b-ii. Recessed square bay plastic back plate with baked corner & Venturi ambient occlusion + plastic grain
  const recessedBaffleMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x161b23,
      map: textures.recessedBayAOMap,
      metalness: 0.03,
      roughness: 0.58,
      clearcoat: 0.02,
      clearcoatRoughness: 0.54,
      specularIntensity: 0.32,
      envMapIntensity: 0.28,
      bumpMap: textures.powderCoatBump,
      bumpScale: 0.0008,
    }),
  );

  // 3c. Fine matte-black polymer/coated protective finger-guard grid inside the recessed square bay
  const wireGuardMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x090b0f,
      metalness: 0.04,
      roughness: 0.6,
      clearcoat: 0.0,
      specularIntensity: 0.26,
      envMapIntensity: 0.22,
    }),
  );

  // 4. Deep matte dark interior cavity walls
  const cavityDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x040507,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.06,
    }),
  );

  // 5. Sculpted satin dark-slate molded polymer axial fan blades (clearly visible behind thin horizontal louvers!)
  const fanBladeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1e2430,
      metalness: 0.06,
      roughness: 0.36,
      clearcoat: 0.14,
      clearcoatRoughness: 0.34,
      specularIntensity: 0.54,
      envMapIntensity: 0.65,
      side: THREE.DoubleSide,
    }),
  );

  // 6. True dead-black powder-coated steel underside U-channel brackets & bolts (NO grey specular wash!)
  const darkMountSteelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x030406,
      metalness: 0.14,
      roughness: 0.65,
      clearcoat: 0.0,
      specularIntensity: 0.12,
      envMapIntensity: 0.06,
      bumpMap: textures.powderCoatBump,
      bumpScale: 0.0007,
    }),
  );

  // 7a. True dead-matte carbon-black EPDM anti-vibration foot blocks (ultra-low specularIntensity kills grey Fresnel completely!)
  const rubberFootMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x020203,
      metalness: 0.0,
      roughness: 0.95,
      clearcoat: 0.0,
      specularIntensity: 0.02,
      envMapIntensity: 0.015,
      bumpMap: textures.rubberFootBump,
      bumpScale: 0.0022,
    }),
  );

  // 7b. Subtle recessed black screw pockets & understated dark-oxide metallic fasteners
  const screwPocketMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x020304,
      metalness: 0.06,
      roughness: 0.88,
      envMapIntensity: 0.06,
    }),
  );

  const screwHeadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2e3540,
      metalness: 0.68,
      roughness: 0.36,
      envMapIntensity: 0.85,
    }),
  );

  // 7c. Understated small mounting clips along inner-left vertical border of the fan guard
  const innerPinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x565f6c,
      metalness: 0.56,
      roughness: 0.38,
      envMapIntensity: 0.72,
    }),
  );

  // 9. Curved fine silver-aluminum evaporator heat-exchanger coil fins & mesh (ONLY on left/rear!)
  const coilMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.evaporatorCoilColorMap,
      bumpMap: textures.evaporatorCoilBumpMap,
      bumpScale: 0.008,
      color: 0xdce3ec,
      metalness: 0.78,
      roughness: 0.3,
      envMapIntensity: 1.25,
      side: THREE.DoubleSide,
    }),
  );

  // 10. Subtle pure warm-ORANGE thermal glow inside circular fan cavity (true orange, never red!)
  const fanCavityGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff9829,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  // 11. Physical molded dark-charcoal/black 3D DAIKIN nameplate (real PBR lighting & shadows, no flat sticker glow!)
  const badgePlaqueMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0e1117,
      metalness: 0.14,
      roughness: 0.46,
      clearcoat: 0.14,
      clearcoatRoughness: 0.34,
      specularIntensity: 0.48,
      envMapIntensity: 0.48,
    }),
  );

  const daikinBadgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.daikinBadgeMap,
      transparent: true,
      metalness: 0.14,
      roughness: 0.46,
      envMapIntensity: 0.42,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: textures.daikinBadgeMap,
      emissiveIntensity: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  const W = HP_DIMS.width;
  const H = HP_DIMS.height;
  const D = HP_DIMS.depth;
  const baseY = HP_DIMS.cabinetBottomY;
  const centerY = HP_DIMS.cabinetCenterY;
  const frontZ = D / 2;

  // ============================================================================
  // PART 1: Detailed Grounded Dead-Matte Black Support Feet + Black U-Channel Brackets
  // ============================================================================
  const footXPositions = [-0.79, 0.78];

  const footBlockShape = new THREE.Shape();
  footBlockShape.moveTo(-0.155, 0);
  footBlockShape.lineTo(0.155, 0);
  footBlockShape.lineTo(0.115, 0.112);
  footBlockShape.lineTo(-0.115, 0.112);
  footBlockShape.closePath();

  const footBlockDepth = D + 0.12;
  const footBlockGeo = trackGeo(
    new THREE.ExtrudeGeometry(footBlockShape, {
      depth: footBlockDepth,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 3,
    }),
  );
  footBlockGeo.computeBoundingBox();
  const footMinY = footBlockGeo.boundingBox ? footBlockGeo.boundingBox.min.y : -0.01;
  footBlockGeo.translate(0, -footMinY, -footBlockDepth / 2);

  // Molded top galvanized-black recessed mounting rail & front/rear anchor pads on each EPDM foot block
  const footRailGeo = trackGeo(new THREE.BoxGeometry(0.088, 0.012, footBlockDepth - 0.06));
  const footPadGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.018, 0.075));

  const bracketUShape = new THREE.Shape();
  bracketUShape.moveTo(-0.095, 0.082);
  bracketUShape.lineTo(-0.095, 0.056);
  bracketUShape.lineTo(-0.068, 0.056);
  bracketUShape.lineTo(-0.068, 0.0);
  bracketUShape.lineTo(0.068, 0.0);
  bracketUShape.lineTo(0.068, 0.056);
  bracketUShape.lineTo(0.095, 0.056);
  bracketUShape.lineTo(0.095, 0.082);
  bracketUShape.lineTo(0.05, 0.082);
  bracketUShape.lineTo(0.05, 0.018);
  bracketUShape.lineTo(-0.05, 0.018);
  bracketUShape.lineTo(-0.05, 0.082);
  bracketUShape.closePath();

  const bracketDepth = D - 0.04;
  const bracketGeo = trackGeo(
    new THREE.ExtrudeGeometry(bracketUShape, {
      depth: bracketDepth,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 2,
    }),
  );
  bracketGeo.translate(0, 0, -bracketDepth / 2);

  const boltGeo = trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.022, 6));

  for (const fx of footXPositions) {
    const footBlock = new THREE.Mesh(footBlockGeo, rubberFootMat);
    footBlock.position.set(fx, 0, 0.015);
    footBlock.castShadow = true;
    footBlock.receiveShadow = true;
    root.add(footBlock);

    const footRail = new THREE.Mesh(footRailGeo, darkMountSteelMat);
    footRail.position.set(fx, 0.126, 0.015);
    footRail.receiveShadow = true;
    root.add(footRail);

    for (const pz of [footBlockDepth / 2 - 0.025, -footBlockDepth / 2 + 0.055]) {
      const pad = new THREE.Mesh(footPadGeo, rubberFootMat);
      pad.position.set(fx, 0.012, pz);
      pad.castShadow = true;
      pad.receiveShadow = true;
      root.add(pad);
    }

    const footBracket = new THREE.Mesh(bracketGeo, darkMountSteelMat);
    footBracket.position.set(fx, 0.128, 0.0);
    footBracket.castShadow = true;
    footBracket.receiveShadow = true;
    root.add(footBracket);

    for (const bz of [bracketDepth / 2 - 0.07, -bracketDepth / 2 + 0.07]) {
      const bolt = new THREE.Mesh(boltGeo, darkMountSteelMat);
      bolt.position.set(fx, 0.152, bz);
      root.add(bolt);
    }
  }

  // Subtle underside condensate drain nozzle under cabinet bottom pan
  const drainGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.03, 0.036, 16));
  const drainMesh = new THREE.Mesh(drainGeo, darkMountSteelMat);
  drainMesh.position.set(-0.08, baseY - 0.016, 0.04);
  root.add(drainMesh);

  // ============================================================================
  // PART 2: Zero-Overlap Stamped Top Cap, Bottom Tray, Multi-Panel Right Side & Front-Left Pillar
  // ============================================================================
  // Strict vertical & Z clearance guarantees ZERO coplanar Z-fighting on every corner & seam!
  const topY = baseY + H;
  const plateShape = createCabinetHorizontalPlateShape(W, D);

  // Bottom metal drip tray: exact Y span [baseY .. baseY + 0.046]
  const bottomTrayGeo = trackGeo(
    new THREE.ExtrudeGeometry(plateShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.007,
      bevelSegments: 4,
      curveSegments: 20,
    }),
  );
  bottomTrayGeo.rotateX(-Math.PI / 2);
  const bottomTrayMesh = new THREE.Mesh(bottomTrayGeo, frameLipMat);
  bottomTrayMesh.position.set(0, baseY + 0.007, 0);
  bottomTrayMesh.castShadow = true;
  bottomTrayMesh.receiveShadow = true;
  root.add(bottomTrayMesh);

  // Overhanging stamped satin top lid cap: exact Y span [topY - 0.046 .. topY + 0.006]
  const topCapGeo = trackGeo(
    new THREE.ExtrudeGeometry(plateShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 5,
      curveSegments: 20,
    }),
  );
  topCapGeo.rotateX(-Math.PI / 2);
  const topCapMesh = new THREE.Mesh(topCapGeo, frameLipMat);
  topCapMesh.position.set(0, topY - 0.038, 0);
  topCapMesh.castShadow = true;
  topCapMesh.receiveShadow = true;
  root.add(topCapMesh);

  // Stamped subtle raised inner lid contour panel on top cap (adds crisp overhead commercial highlight lines!)
  const topStampShape = createCabinetHorizontalPlateShape(W - 0.2, D - 0.16);
  const topStampGeo = trackGeo(
    new THREE.ExtrudeGeometry(topStampShape, {
      depth: 0.004,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.008,
      bevelSegments: 3,
      curveSegments: 16,
    }),
  );
  topStampGeo.rotateX(-Math.PI / 2);
  const topStampMesh = new THREE.Mesh(topStampGeo, casingMat);
  topStampMesh.position.set(0, topY + 0.0075, 0);
  topStampMesh.receiveShadow = true;
  root.add(topStampMesh);

  // Strict vertical panel height leaving 2mm crisp architectural shadow reveals at top cap & bottom tray
  const wallBotY = baseY + 0.048;
  const wallTopY = topY - 0.048;
  const wallH = wallTopY - wallBotY; // 1.924
  const wallCenterY = (wallBotY + wallTopY) / 2;

  // Front bezel sits strictly in Z = [frontZ - 0.056 .. frontZ + 0.006]
  // Side panels start strictly behind at z <= frontZ - 0.060 (4mm physical recessed vertical corner seam!)
  const frontBezelBackZ = frontZ - 0.058;
  const sidePanelThick = 0.032;
  const rightOuterX = W / 2;

  // 2A. Front-Right Rolled Corner Return Panel (matches vertical strip right behind front bezel in photo 1)
  const rightFrontStartZ = frontBezelBackZ - 0.003; // 0.409
  const rightFrontEndZ = frontZ - 0.146; // 0.324
  const rightFrontDepth = rightFrontStartZ - rightFrontEndZ;
  const rightFrontGeo = trackGeo(new THREE.BoxGeometry(sidePanelThick, wallH, rightFrontDepth));
  const rightFrontMesh = new THREE.Mesh(rightFrontGeo, casingMat);
  rightFrontMesh.position.set(
    rightOuterX - sidePanelThick / 2,
    wallCenterY,
    (rightFrontStartZ + rightFrontEndZ) / 2,
  );
  rightFrontMesh.castShadow = true;
  rightFrontMesh.receiveShadow = true;
  root.add(rightFrontMesh);

  // 2B. Main Stamped Right Compressor Service Panel (separated by a REAL 5mm recessed vertical seam — ZERO Z-fighting!)
  const rightMainStartZ = rightFrontEndZ - 0.005; // 0.319
  const rightMainEndZ = -D / 2 + 0.038; // -0.432
  const rightMainDepth = rightMainStartZ - rightMainEndZ;
  const rightMainGeo = trackGeo(new THREE.BoxGeometry(sidePanelThick, wallH, rightMainDepth));
  const rightMainMesh = new THREE.Mesh(rightMainGeo, casingMat);
  rightMainMesh.position.set(
    rightOuterX - sidePanelThick / 2,
    wallCenterY,
    (rightMainStartZ + rightMainEndZ) / 2,
  );
  rightMainMesh.castShadow = true;
  rightMainMesh.receiveShadow = true;
  root.add(rightMainMesh);

  // 2C. Rear-Right Corner Wrap Strip (cleanly separated from main panel & rear panel)
  const rightRearStartZ = rightMainEndZ - 0.004;
  const rightRearEndZ = -D / 2 + 0.006;
  const rightRearDepth = rightRearStartZ - rightRearEndZ;
  const rightRearCornerGeo = trackGeo(new THREE.BoxGeometry(sidePanelThick, wallH, rightRearDepth));
  const rightRearCornerMesh = new THREE.Mesh(rightRearCornerGeo, casingMat);
  rightRearCornerMesh.position.set(
    rightOuterX - sidePanelThick / 2,
    wallCenterY,
    (rightRearStartZ + rightRearEndZ) / 2,
  );
  rightRearCornerMesh.castShadow = true;
  rightRearCornerMesh.receiveShadow = true;
  root.add(rightRearCornerMesh);

  // 2D. Recessed Inner Dark Steel Seam Flange behind all right-side vertical panel gaps (inward by 6mm -> ZERO Z-fighting!)
  const rightBackingGeo = trackGeo(new THREE.BoxGeometry(0.014, wallH - 0.01, D - 0.06));
  const rightBackingMesh = new THREE.Mesh(rightBackingGeo, cavityDarkMat);
  rightBackingMesh.position.set(rightOuterX - 0.016, wallCenterY, -0.01);
  root.add(rightBackingMesh);

  // 2E. Authentic Lower-Right Stamped Service Valve Cover Plate + Subtle Side Panel Screws (photo 1!)
  const servicePlateShape = new THREE.Shape();
  const spW = 0.44;
  const spH = 0.42;
  const spR = 0.016;
  servicePlateShape.moveTo(-spW / 2 + spR, -spH / 2);
  servicePlateShape.lineTo(spW / 2 - spR, -spH / 2);
  servicePlateShape.quadraticCurveTo(spW / 2, -spH / 2, spW / 2, -spH / 2 + spR);
  servicePlateShape.lineTo(spW / 2, spH / 2 - spR);
  servicePlateShape.quadraticCurveTo(spW / 2, spH / 2, spW / 2 - spR, spH / 2);
  servicePlateShape.lineTo(-spW / 2 + spR, spH / 2);
  servicePlateShape.quadraticCurveTo(-spW / 2, spH / 2, -spW / 2, spH / 2 - spR);
  servicePlateShape.lineTo(-spW / 2, -spH / 2 + spR);
  servicePlateShape.quadraticCurveTo(-spW / 2, -spH / 2, -spW / 2 + spR, -spH / 2);

  const servicePlateGeo = trackGeo(
    new THREE.ExtrudeGeometry(servicePlateShape, {
      depth: 0.005,
      bevelEnabled: true,
      bevelThickness: 0.0025,
      bevelSize: 0.003,
      bevelSegments: 2,
    }),
  );
  servicePlateGeo.rotateY(Math.PI / 2);
  const servicePlateMesh = new THREE.Mesh(servicePlateGeo, frameLipMat);
  // Positioned strictly proud of rightMainMesh (x = rightOuterX + 0.001) at authentic bottom-right height (top ~0.684)
  servicePlateMesh.position.set(rightOuterX + 0.001, baseY + 0.28, -0.14);
  servicePlateMesh.castShadow = true;
  servicePlateMesh.receiveShadow = true;
  root.add(servicePlateMesh);

  // Subtle recessed dark border shadow lip behind service valve plate
  const serviceGasketGeo = trackGeo(new THREE.BoxGeometry(0.003, spH + 0.012, spW + 0.012));
  const serviceGasketMesh = new THREE.Mesh(serviceGasketGeo, cavityDarkMat);
  serviceGasketMesh.position.set(rightOuterX + 0.0002, baseY + 0.28, -0.14);
  root.add(serviceGasketMesh);

  // Authentic small dark-steel fasteners along right panel perimeter & service cover (visible in photo 1)
  const sideScrewGeo = trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.006, 10));
  sideScrewGeo.rotateZ(Math.PI / 2);
  const sideScrewCoords: [number, number][] = [
    [topY - 0.024, frontZ - 0.085],
    [baseY + 0.024, frontZ - 0.085],
    [baseY + 0.024, -D / 2 + 0.05],
    [topY - 0.024, -D / 2 + 0.05],
    [baseY + 0.455, -0.33],
    [baseY + 0.455, 0.05],
    [baseY + 0.105, -0.33],
    [baseY + 0.105, 0.05],
  ];
  const sideScrews = new THREE.InstancedMesh(sideScrewGeo, screwHeadMat, sideScrewCoords.length);
  const sideDummy = new THREE.Object3D();
  for (let i = 0; i < sideScrewCoords.length; i++) {
    const [sy, sz] = sideScrewCoords[i];
    const isCoverScrew = i >= 4;
    sideDummy.position.set(rightOuterX + (isCoverScrew ? 0.0085 : 0.005), sy, sz);
    sideDummy.rotation.set(0, 0, 0);
    sideDummy.scale.set(1, 1, 1);
    sideDummy.updateMatrix();
    sideScrews.setMatrixAt(i, sideDummy.matrix);
  }
  sideScrews.instanceMatrix.needsUpdate = true;
  sideScrews.computeBoundingSphere();
  root.add(sideScrews);

  // 2F. Rear-Right Sheet-Metal Back Panel (strictly clear of rightRearCornerMesh by 4mm -> ZERO corner Z-fight!)
  const rearRightW = 0.31;
  const rearRightGeo = trackGeo(new THREE.BoxGeometry(rearRightW, wallH, 0.03));
  const rearRightMesh = new THREE.Mesh(rearRightGeo, casingMat);
  rearRightMesh.position.set(
    rightOuterX - sidePanelThick - 0.004 - rearRightW / 2,
    wallCenterY,
    -D / 2 + 0.015,
  );
  rearRightMesh.castShadow = true;
  rearRightMesh.receiveShadow = true;
  root.add(rearRightMesh);

  // 2G. Front-Left Vertical Corner Pillar (strictly behind front bezel & between top/bottom caps -> ZERO Z-fight!)
  const leftPillarDepth = 0.106;
  const leftPillarGeo = trackGeo(new THREE.BoxGeometry(0.052, wallH, leftPillarDepth));
  const leftPillarMesh = new THREE.Mesh(leftPillarGeo, casingMat);
  leftPillarMesh.position.set(
    -W / 2 + 0.026,
    wallCenterY,
    frontBezelBackZ - 0.003 - leftPillarDepth / 2,
  );
  leftPillarMesh.castShadow = true;
  leftPillarMesh.receiveShadow = true;
  root.add(leftPillarMesh);

  // Dark inner backing behind front-left vertical seam
  const leftBackingGeo = trackGeo(new THREE.BoxGeometry(0.014, wallH - 0.01, 0.06));
  const leftBackingMesh = new THREE.Mesh(leftBackingGeo, cavityDarkMat);
  leftBackingMesh.position.set(-W / 2 + 0.016, wallCenterY, frontBezelBackZ - 0.002);
  root.add(leftBackingMesh);

  // ============================================================================
  // PART 3: Curved Left-to-Rear Aluminum Evaporator Heat-Exchanger Coil + Slim Chassis Trim
  // ============================================================================
  const coilGeo = trackGeo(createCurvedEvaporatorCoilGeometry(W - 0.012, wallH - 0.01, D - 0.012));
  const coilMesh = new THREE.Mesh(coilGeo, coilMat);
  coilMesh.position.set(0, wallCenterY, 0);
  coilMesh.castShadow = true;
  coilMesh.receiveShadow = true;
  root.add(coilMesh);

  // Dark inner structural core strictly inside the coil so there are zero see-through gaps
  const innerCoreGeo = trackGeo(new THREE.BoxGeometry(W - 0.24, wallH - 0.08, D - 0.34));
  const innerCoreMesh = new THREE.Mesh(innerCoreGeo, cavityDarkMat);
  innerCoreMesh.position.set(0.06, wallCenterY, -0.1);
  root.add(innerCoreMesh);

  // ============================================================================
  // PART 4: Single Unified Beveled Front Metallic Perimeter Bezel (ZERO Corner Overlap/Z-Fighting!)
  // ============================================================================
  const frameThick = 0.042;
  const bezelOuterW = W - 0.006; // + bevelSize 0.003*2 -> exact W
  const bezelOuterH = wallH;
  const bezelInnerW = W - frameThick * 2;
  const bezelInnerH = wallH - 0.018;
  const bezelOuterR = 0.016;

  const bezelShape = new THREE.Shape();
  const bhw = bezelOuterW / 2;
  const bhh = bezelOuterH / 2;
  bezelShape.moveTo(-bhw + bezelOuterR, -bhh);
  bezelShape.lineTo(bhw - bezelOuterR, -bhh);
  bezelShape.quadraticCurveTo(bhw, -bhh, bhw, -bhh + bezelOuterR);
  bezelShape.lineTo(bhw, bhh - bezelOuterR);
  bezelShape.quadraticCurveTo(bhw, bhh, bhw - bezelOuterR, bhh);
  bezelShape.lineTo(-bhw + bezelOuterR, bhh);
  bezelShape.quadraticCurveTo(-bhw, bhh, -bhw, bhh - bezelOuterR);
  bezelShape.lineTo(-bhw, -bhh + bezelOuterR);
  bezelShape.quadraticCurveTo(-bhw, -bhh, -bhw + bezelOuterR, -bhh);

  const bezelHole = new THREE.Path();
  const bihw = bezelInnerW / 2;
  const bihh = bezelInnerH / 2;
  bezelHole.moveTo(-bihw, -bihh);
  bezelHole.lineTo(-bihw, bihh);
  bezelHole.lineTo(bihw, bihh);
  bezelHole.lineTo(bihw, -bihh);
  bezelHole.closePath();
  bezelShape.holes.push(bezelHole);

  const bezelDepth = 0.056;
  const bezelGeo = trackGeo(
    new THREE.ExtrudeGeometry(bezelShape, {
      depth: bezelDepth,
      bevelEnabled: true,
      bevelThickness: 0.0035,
      bevelSize: 0.003,
      bevelSegments: 3,
      curveSegments: 10,
    }),
  );
  const frontBezelMesh = new THREE.Mesh(bezelGeo, frameLipMat);
  // Spans Z = [frontZ - 0.056 .. frontZ + 0.007] cleanly ahead of all side panels & clear of top/bottom caps!
  frontBezelMesh.position.set(0, wallCenterY, frontZ - bezelDepth + 0.0035);
  frontBezelMesh.castShadow = true;
  frontBezelMesh.receiveShadow = true;
  root.add(frontBezelMesh);

  // Shared front grille & recessed square fan-bay ("inham") dimensions
  const innerW = W - frameThick * 2;
  const grilleLeftX = -innerW / 2 + 0.008;
  const grilleRightX = innerW / 2 - 0.008;
  const dividerX = HP_DIMS.dividerX;
  const leftZoneW = dividerX - grilleLeftX - 0.012;
  const rightZoneW = grilleRightX - dividerX - 0.012;
  const leftZoneCenterX = grilleLeftX + leftZoneW / 2;
  const rightZoneCenterX = dividerX + 0.012 + rightZoneW / 2;

  const grilleTopY = wallTopY - 0.018; // 2.144
  const grilleBotY = wallBotY + 0.024; // 0.262
  const grilleSpanH = grilleTopY - grilleBotY;
  const slatCount = 35;
  const rowStepY = grilleSpanH / (slatCount - 1);
  const brickRowCount = 5;

  // Exact square recessed fan-bay ("inham") boundaries strictly enclosing the circular Venturi shroud & bottom slat
  // AND strictly contained inside outerFrontShape ([-1.275..+1.275] x [-0.962..+0.962]) so ShapeGeometry hole NEVER collapses!
  const fanBayLeftX = -1.145;
  const fanBayRightX = 0.358;
  const fanBayTopY = grilleTopY - (brickRowCount - 0.25) * rowStepY; // ~1.881
  const fanBayBotY = grilleBotY - 0.012; // 0.250 -> local -0.950 (strictly 12mm inside outerFrontShape bottom -0.962!)
  const fanBayW = fanBayRightX - fanBayLeftX;
  const fanBayH = fanBayTopY - fanBayBotY;
  const fanBayCenterX = (fanBayLeftX + fanBayRightX) / 2;
  const fanBayCenterY = (fanBayBotY + fanBayTopY) / 2;

  // Z-depth layers (strictly non-intersecting -> ZERO glitching, BOLD visible 4cm stepped square inham!):
  const outerPlateZ = frontZ - 0.045;
  const inhamFrontZ = frontZ - 0.01;
  const inhamBackZ = frontZ - 0.108;
  const inhamDepth = inhamFrontZ - inhamBackZ; // 0.098 bold visible 3D inward step!
  const inhamMidZ = (inhamFrontZ + inhamBackZ) / 2;
  const shroudRadius = HP_DIMS.fanRadius + 0.018;

  // 4A. Outer Plastic Front Backing Plate (solid behind top 5 brick rows, right compressor side, & margins;
  //     has a sharp RECTANGULAR CUTOUT strictly inside its outer boundary opening cleanly into the recessed square fan bay!)
  const outerPlateHalfW = innerW / 2 + 0.016; // 1.274
  const outerPlateHalfH = wallH / 2; // 0.962
  const outerFrontShape = new THREE.Shape();
  outerFrontShape.moveTo(-outerPlateHalfW, -outerPlateHalfH);
  outerFrontShape.lineTo(outerPlateHalfW, -outerPlateHalfH);
  outerFrontShape.lineTo(outerPlateHalfW, outerPlateHalfH);
  outerFrontShape.lineTo(-outerPlateHalfW, outerPlateHalfH);
  outerFrontShape.closePath();

  const squareInhamHole = new THREE.Path();
  squareInhamHole.moveTo(fanBayLeftX, fanBayBotY - centerY);
  squareInhamHole.lineTo(fanBayLeftX, fanBayTopY - centerY);
  squareInhamHole.lineTo(fanBayRightX, fanBayTopY - centerY);
  squareInhamHole.lineTo(fanBayRightX, fanBayBotY - centerY);
  squareInhamHole.closePath();
  outerFrontShape.holes.push(squareInhamHole);

  const outerFrontGeo = trackGeo(new THREE.ShapeGeometry(outerFrontShape, 12));
  const outerFrontPlate = new THREE.Mesh(outerFrontGeo, innerPlasticMat);
  outerFrontPlate.position.set(0, centerY, outerPlateZ);
  outerFrontPlate.castShadow = true;
  outerFrontPlate.receiveShadow = true;
  root.add(outerFrontPlate);

  // 4B. Physical 3D Square Recessed INHAM Step Frame (4 bold inward-stepping walls starting right at the outer slat plane!)
  const inhamWallThick = 0.018;
  const inhamHWallGeo = trackGeo(new THREE.BoxGeometry(fanBayW + inhamWallThick * 2, inhamWallThick, inhamDepth));
  const inhamTopWall = new THREE.Mesh(inhamHWallGeo, innerPlasticMat);
  inhamTopWall.position.set(fanBayCenterX, fanBayTopY + inhamWallThick * 0.5, inhamMidZ);
  inhamTopWall.castShadow = true;
  inhamTopWall.receiveShadow = true;

  const inhamBotWall = new THREE.Mesh(inhamHWallGeo, innerPlasticMat);
  inhamBotWall.position.set(fanBayCenterX, fanBayBotY - inhamWallThick * 0.5, inhamMidZ);
  inhamBotWall.castShadow = true;
  inhamBotWall.receiveShadow = true;

  const inhamVWallGeo = trackGeo(new THREE.BoxGeometry(inhamWallThick, fanBayH, inhamDepth));
  const inhamLeftWall = new THREE.Mesh(inhamVWallGeo, innerPlasticMat);
  inhamLeftWall.position.set(fanBayLeftX - inhamWallThick * 0.5, fanBayCenterY, inhamMidZ);
  inhamLeftWall.castShadow = true;
  inhamLeftWall.receiveShadow = true;

  const inhamRightWall = new THREE.Mesh(inhamVWallGeo, innerPlasticMat);
  inhamRightWall.position.set(fanBayRightX + inhamWallThick * 0.5, fanBayCenterY, inhamMidZ);
  inhamRightWall.castShadow = true;
  inhamRightWall.receiveShadow = true;

  root.add(inhamTopWall, inhamBotWall, inhamLeftWall, inhamRightWall);

  // 4C. Recessed Square Fan-Bay Plastic Back Wall (seated 2mm strictly behind the 4 inham walls -> ZERO Z-fighting!)
  const recessedBaffleShape = new THREE.Shape();
  recessedBaffleShape.moveTo(fanBayLeftX - 0.012, fanBayBotY - centerY - 0.012);
  recessedBaffleShape.lineTo(fanBayRightX + 0.012, fanBayBotY - centerY - 0.012);
  recessedBaffleShape.lineTo(fanBayRightX + 0.012, fanBayTopY - centerY + 0.012);
  recessedBaffleShape.lineTo(fanBayLeftX - 0.012, fanBayTopY - centerY + 0.012);
  recessedBaffleShape.closePath();

  const fanHole = new THREE.Path();
  const holeLocalX = HP_DIMS.fanCenterX;
  const holeLocalY = HP_DIMS.fanCenterY - centerY;
  fanHole.absarc(holeLocalX, holeLocalY, shroudRadius, 0, Math.PI * 2, true);
  recessedBaffleShape.holes.push(fanHole);

  const baffleGeo = trackGeo(new THREE.ShapeGeometry(recessedBaffleShape, 56));
  const bafflePos = baffleGeo.attributes.position;
  const baffleUv = baffleGeo.attributes.uv;
  for (let i = 0; i < bafflePos.count; i++) {
    const u = (bafflePos.getX(i) - fanBayLeftX) / Math.max(0.001, fanBayW);
    const v = (bafflePos.getY(i) - (fanBayBotY - centerY)) / Math.max(0.001, fanBayH);
    baffleUv.setXY(i, Math.max(0, Math.min(1, u)), Math.max(0, Math.min(1, v)));
  }
  baffleUv.needsUpdate = true;

  const baffleMesh = new THREE.Mesh(baffleGeo, recessedBaffleMat);
  baffleMesh.position.set(0, centerY, inhamBackZ - 0.002);
  baffleMesh.receiveShadow = true;
  root.add(baffleMesh);

  // 4D. Sculpted Molded-Plastic Venturi Bell-Mouth Circular Fan Shroud (catches crisp curved highlight + louver shadows!)
  const bellPts: THREE.Vector2[] = [];
  const bellSteps = 14;
  for (let i = 0; i <= bellSteps; i++) {
    const t = i / bellSteps; // 0 = rear inside cavity, 1 = front flared lip meeting recessed plastic wall
    const flare = Math.pow(t, 2.2) * 0.036;
    const r = HP_DIMS.fanRadius + 0.008 + flare;
    const zPos = -0.165 + t * 0.17;
    bellPts.push(new THREE.Vector2(r, zPos));
  }
  const shroudGeo = trackGeo(new THREE.LatheGeometry(bellPts, 64));
  shroudGeo.rotateX(Math.PI / 2);
  const shroudMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x151922,
      metalness: 0.04,
      roughness: 0.52,
      clearcoat: 0.05,
      clearcoatRoughness: 0.45,
      specularIntensity: 0.36,
      envMapIntensity: 0.34,
      side: THREE.DoubleSide,
    }),
  );
  const shroudMesh = new THREE.Mesh(shroudGeo, shroudMat);
  shroudMesh.position.set(HP_DIMS.fanCenterX, HP_DIMS.fanCenterY, inhamBackZ);
  shroudMesh.castShadow = true;
  shroudMesh.receiveShadow = true;
  root.add(shroudMesh);

  // Dark deep recessed circular back-chamber behind the fan + subtle radial warm orange glow disc
  const chamberBackGeo = trackGeo(new THREE.CircleGeometry(shroudRadius + 0.04, 48));
  const chamberBackMesh = new THREE.Mesh(chamberBackGeo, cavityDarkMat);
  chamberBackMesh.position.set(HP_DIMS.fanCenterX, HP_DIMS.fanCenterY, frontZ - 0.305);
  root.add(chamberBackMesh);

  // Soft pure warm-orange radial gradient disc inside the fan cavity (true warm orange, never red)
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 256;
  glowCanvas.height = 256;
  const gCtx = glowCanvas.getContext('2d')!;
  const radGrad = gCtx.createRadialGradient(128, 128, 12, 128, 128, 126);
  radGrad.addColorStop(0.0, 'rgba(255, 184, 64, 0.92)');
  radGrad.addColorStop(0.42, 'rgba(255, 140, 28, 0.58)');
  radGrad.addColorStop(0.76, 'rgba(245, 114, 16, 0.20)');
  radGrad.addColorStop(1.0, 'rgba(235, 102, 10, 0.0)');
  gCtx.fillStyle = radGrad;
  gCtx.fillRect(0, 0, 256, 256);
  const cavityGlowTex = new THREE.CanvasTexture(glowCanvas);
  cavityGlowTex.colorSpace = THREE.SRGBColorSpace;
  fanCavityGlowMat.map = cavityGlowTex;

  const cavityGlowGeo = trackGeo(new THREE.CircleGeometry(HP_DIMS.fanRadius * 1.02, 48));
  const cavityGlowMesh = new THREE.Mesh(cavityGlowGeo, fanCavityGlowMat);
  cavityGlowMesh.position.set(HP_DIMS.fanCenterX, HP_DIMS.fanCenterY, frontZ - 0.29);
  root.add(cavityGlowMesh);

  // Rear motor support spider struts (4 slim spokes holding motor behind fan blades)
  const strutGeo = trackGeo(new THREE.BoxGeometry(0.03, HP_DIMS.fanRadius * 1.95, 0.025));
  for (let i = 0; i < 2; i++) {
    const strut = new THREE.Mesh(strutGeo, cavityDarkMat);
    strut.position.set(HP_DIMS.fanCenterX, HP_DIMS.fanCenterY, frontZ - 0.258);
    strut.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
    root.add(strut);
  }

  // ============================================================================
  // PART 5: Authentic Daikin Altherma 4 Molded-Plastic Rotor (3 Wide Blades + 3-Notched Hub & Deep Cup Dome!)
  // ============================================================================
  const fanGroup = new THREE.Group();
  fanGroup.name = 'AxialFanRotor';
  // Seated cleanly at frontZ - 0.175 inside the recessed Venturi shroud (zero clipping with wire mesh or slats!)
  fanGroup.position.set(HP_DIMS.fanCenterX, HP_DIMS.fanCenterY, frontZ - 0.175);
  root.add(fanGroup);

  // Base hub cylinder with deep dark central cup/bore matching macro photo image_5b3f9f86.png
  const hubBasePts = [
    new THREE.Vector2(0.001, 0.002),
    new THREE.Vector2(0.098, 0.002),
    new THREE.Vector2(0.102, 0.032),
    new THREE.Vector2(0.194, 0.032),
    new THREE.Vector2(0.198, -0.056),
    new THREE.Vector2(0.175, -0.066),
  ];
  const hubBaseGeo = trackGeo(new THREE.LatheGeometry(hubBasePts, 56));
  hubBaseGeo.rotateX(Math.PI / 2);
  const hubBaseMesh = new THREE.Mesh(hubBaseGeo, cavityDarkMat);
  hubBaseMesh.castShadow = true;
  hubBaseMesh.receiveShadow = true;
  fanGroup.add(hubBaseMesh);

  // Exact 3-pad flat annular molded-plastic hub ring with 3 bold recessed radial notches 120 deg apart (image_5b3f9f86.png!)
  const hubFaceMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x202734,
      metalness: 0.08,
      roughness: 0.36,
      clearcoat: 0.14,
      clearcoatRoughness: 0.34,
      specularIntensity: 0.56,
      envMapIntensity: 0.65,
    }),
  );

  const padInnerR = 0.106;
  const padOuterR = 0.196;
  const notchHalfAngle = 0.235; // ~27 deg crisp radial cutout notch between each of the 3 wide flat pads
  const padSpanAngle = (Math.PI * 2) / 3 - notchHalfAngle * 2;
  const padShape = new THREE.Shape();
  padShape.absarc(0, 0, padOuterR, -padSpanAngle / 2, padSpanAngle / 2, false);
  padShape.absarc(0, 0, padInnerR, padSpanAngle / 2, -padSpanAngle / 2, true);
  padShape.closePath();

  const hubPadGeo = trackGeo(
    new THREE.ExtrudeGeometry(padShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 3,
      curveSegments: 28,
    }),
  );

  for (let i = 0; i < 3; i++) {
    const padMesh = new THREE.Mesh(hubPadGeo, hubFaceMat);
    padMesh.position.set(0, 0, 0.032);
    // Align the 3 wide curved hub pads cleanly with the 3 blade roots (notches at 10:30, 2:30, 6:30)
    padMesh.rotation.z = (i * Math.PI * 2) / 3 + Math.PI / 6;
    padMesh.castShadow = true;
    padMesh.receiveShadow = true;
    fanGroup.add(padMesh);
  }

  // Crisp slim raised circular inner collar lip ringing the deep black center bore (image_5b3f9f86.png!)
  const innerCollarGeo = trackGeo(new THREE.TorusGeometry(0.103, 0.006, 14, 56));
  const innerCollarMesh = new THREE.Mesh(innerCollarGeo, hubFaceMat);
  innerCollarMesh.position.set(0, 0, 0.054);
  innerCollarMesh.castShadow = true;
  innerCollarMesh.receiveShadow = true;
  fanGroup.add(innerCollarMesh);

  // Smooth recessed satin-black molded plastic convex center dome inside the dark circular cup
  const centerDomeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1c222e,
      metalness: 0.08,
      roughness: 0.24,
      clearcoat: 0.2,
      clearcoatRoughness: 0.28,
      specularIntensity: 0.62,
      envMapIntensity: 0.68,
    }),
  );
  const hubCapGeo = trackGeo(new THREE.SphereGeometry(0.084, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.52));
  hubCapGeo.rotateX(Math.PI / 2);
  const hubCapMesh = new THREE.Mesh(hubCapGeo, centerDomeMat);
  hubCapMesh.position.set(0, 0, 0.004);
  hubCapMesh.castShadow = true;
  hubCapMesh.receiveShadow = true;
  fanGroup.add(hubCapMesh);

  // 3 massive, ultra-broad swept sickle blades spanning cleanly from the notched hub outer ring to shroud lip
  const singleBladeGeo = trackGeo(
    createSweptFanBladeGeometry(HP_DIMS.fanHubRadius - 0.018, HP_DIMS.fanRadius - 0.014),
  );
  for (let i = 0; i < 3; i++) {
    const bladeMesh = new THREE.Mesh(singleBladeGeo, fanBladeMat);
    bladeMesh.rotation.z = (i * Math.PI * 2) / 3;
    bladeMesh.castShadow = true;
    bladeMesh.receiveShadow = true;
    fanGroup.add(bladeMesh);
  }

  // ============================================================================
  // PART 6: Outer Flush METAL Louvers + Recessed 4cm-Stepped Fan-Bay Slats + Plastic Bricks/Wire + Badge
  // ============================================================================
  const dummy = new THREE.Object3D();

  // 6A. Split Left Horizontal Slats cleanly into FLUSH Outer Surround (z = frontZ - 0.014) vs
  //     RECESSED Square Fan-Bay Slats (z = frontZ - 0.054) so the 4cm square inward step is unmistakably visible!
  const lowerRowCount = slatCount - brickRowCount;
  const leftMarginW = Math.max(0.02, fanBayLeftX - inhamWallThick - grilleLeftX);
  const leftMarginCenterX = grilleLeftX + leftMarginW / 2;
  const rightMarginLeftX = fanBayRightX + inhamWallThick;
  const rightMarginW = Math.max(0.015, dividerX - 0.01 - rightMarginLeftX);
  const rightMarginCenterX = rightMarginLeftX + rightMarginW / 2;

  const topHeaderSlatGeo = trackGeo(new THREE.BoxGeometry(leftZoneW, 0.011, 0.02));
  const leftMarginSlatGeo = trackGeo(new THREE.BoxGeometry(leftMarginW, 0.011, 0.02));
  const rightMarginSlatGeo = trackGeo(new THREE.BoxGeometry(rightMarginW, 0.011, 0.02));
  // Slim horizontal metal louver fins inside the recessed fan bay (~85% clear sightline onto the rotating rotor!)
  const recessedFanSlatGeo = trackGeo(new THREE.BoxGeometry(fanBayW - 0.008, 0.0082, 0.015));
  const rightSlatGeo = trackGeo(new THREE.BoxGeometry(rightZoneW, 0.02, 0.026));

  const topHeaderSlats = new THREE.InstancedMesh(topHeaderSlatGeo, frontMetalGrilleMat, brickRowCount);
  const leftMarginSlats = new THREE.InstancedMesh(leftMarginSlatGeo, frontMetalGrilleMat, lowerRowCount);
  const rightMarginSlats = new THREE.InstancedMesh(rightMarginSlatGeo, frontMetalGrilleMat, lowerRowCount);
  const recessedFanSlats = new THREE.InstancedMesh(recessedFanSlatGeo, frontMetalGrilleMat, lowerRowCount);
  const rightSlats = new THREE.InstancedMesh(rightSlatGeo, frontMetalGrilleMat, slatCount);

  for (const m of [topHeaderSlats, leftMarginSlats, rightMarginSlats, recessedFanSlats, rightSlats]) {
    m.castShadow = true;
    m.receiveShadow = true;
  }

  for (let i = 0; i < slatCount; i++) {
    const t = i / (slatCount - 1);
    const y = grilleTopY - t * grilleSpanH;

    if (i < brickRowCount) {
      dummy.position.set(leftZoneCenterX, y, frontZ - 0.014);
      dummy.rotation.set(0.08, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      topHeaderSlats.setMatrixAt(i, dummy.matrix);
    } else {
      const idx = i - brickRowCount;
      // Flush outer left margin slat
      dummy.position.set(leftMarginCenterX, y, frontZ - 0.014);
      dummy.rotation.set(0.08, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      leftMarginSlats.setMatrixAt(idx, dummy.matrix);

      // Flush outer right margin lip slat
      dummy.position.set(rightMarginCenterX, y, frontZ - 0.014);
      dummy.rotation.set(0.08, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rightMarginSlats.setMatrixAt(idx, dummy.matrix);

      // Stepped-in recessed square fan-bay slat (4.0 cm deeper back inside the square inham, near-horizontal for clear view!)
      dummy.position.set(fanBayCenterX, y, frontZ - 0.054);
      dummy.rotation.set(0.03, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      recessedFanSlats.setMatrixAt(idx, dummy.matrix);
    }

    // Flush right compressor-bay solid horizontal metal slats
    dummy.position.set(rightZoneCenterX, y, frontZ - 0.017);
    dummy.rotation.set(0.07, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    rightSlats.setMatrixAt(i, dummy.matrix);
  }
  for (const m of [topHeaderSlats, leftMarginSlats, rightMarginSlats, recessedFanSlats, rightSlats]) {
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }
  root.add(topHeaderSlats, leftMarginSlats, rightMarginSlats, recessedFanSlats, rightSlats);

  // 6B. Outer Vertical METAL Divider Seam (separates left louver zone from right solid louver zone)
  const dividerGeo = trackGeo(new THREE.BoxGeometry(0.022, grilleSpanH + 0.02, 0.026));
  const dividerMesh = new THREE.Mesh(dividerGeo, frontMetalGrilleMat);
  dividerMesh.position.set(dividerX, centerY, frontZ - 0.016);
  dividerMesh.castShadow = true;
  dividerMesh.receiveShadow = true;
  root.add(dividerMesh);

  // 6C. Exact Recessed Circular Screw Pockets + Metallic Screw Heads & Inner-Left Guard Pins (image_a5b2d560.png!)
  const topScrewY = baseY + H - 0.068;
  const midScrewY = baseY + H * 0.51;
  const botScrewY = baseY + 0.088;

  const majorScrewPositions: [number, number][] = [
    [-1.19, topScrewY], // Top-left corner
    [dividerX - 0.028, topScrewY], // Top-divider left twin
    [dividerX + 0.036, topScrewY], // Top-divider right twin
    [1.16, topScrewY], // Top-right corner
    [-1.195, midScrewY], // Mid-left outer frame
    [dividerX - 0.028, midScrewY], // Mid-divider right of fan circle
    [-1.19, botScrewY], // Bottom-left corner
    [dividerX - 0.028, botScrewY], // Bottom-divider left twin
    [dividerX + 0.036, botScrewY], // Bottom-divider right twin
    [1.16, botScrewY], // Bottom-right corner
  ];

  // Subtle recessed circular dark pocket bezel + recessed socket + understated dark-oxide screw head
  const pocketRingGeo = trackGeo(new THREE.TorusGeometry(0.015, 0.0038, 10, 18));
  const pocketWellGeo = trackGeo(new THREE.CircleGeometry(0.0145, 16));
  const screwHeadGeo = trackGeo(new THREE.CylinderGeometry(0.0052, 0.0052, 0.008, 10));
  screwHeadGeo.rotateX(Math.PI / 2);

  const pocketRings = new THREE.InstancedMesh(pocketRingGeo, frontMetalGrilleMat, majorScrewPositions.length);
  const pocketWells = new THREE.InstancedMesh(pocketWellGeo, screwPocketMat, majorScrewPositions.length);
  const screwHeads = new THREE.InstancedMesh(screwHeadGeo, screwHeadMat, majorScrewPositions.length);

  for (let i = 0; i < majorScrewPositions.length; i++) {
    const [sx, sy] = majorScrewPositions[i];
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);

    // Strictly ahead of frontmost slat plane (frontZ - 0.004) so zero slat clipping or flicker!
    dummy.position.set(sx, sy, frontZ - 0.0008);
    dummy.updateMatrix();
    pocketRings.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sx, sy, frontZ - 0.0022);
    dummy.updateMatrix();
    pocketWells.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sx, sy, frontZ - 0.0014);
    dummy.updateMatrix();
    screwHeads.setMatrixAt(i, dummy.matrix);
  }
  pocketRings.instanceMatrix.needsUpdate = true;
  pocketWells.instanceMatrix.needsUpdate = true;
  screwHeads.instanceMatrix.needsUpdate = true;
  pocketRings.computeBoundingSphere();
  pocketWells.computeBoundingSphere();
  screwHeads.computeBoundingSphere();
  root.add(pocketRings, pocketWells, screwHeads);

  // 3 understated tiny mounting pins seated right along the recessed left edge of the square fan inham
  const innerLeftPinPositions: [number, number][] = [
    [fanBayLeftX + 0.022, baseY + H * 0.83],
    [fanBayLeftX + 0.022, baseY + H * 0.655],
    [fanBayLeftX + 0.022, baseY + H * 0.228],
  ];
  const innerPinGeo = trackGeo(new THREE.CylinderGeometry(0.0042, 0.0042, 0.006, 10));
  innerPinGeo.rotateX(Math.PI / 2);
  const innerPins = new THREE.InstancedMesh(innerPinGeo, innerPinMat, innerLeftPinPositions.length);
  for (let i = 0; i < innerLeftPinPositions.length; i++) {
    dummy.position.set(innerLeftPinPositions[i][0], innerLeftPinPositions[i][1], frontZ - 0.043);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    innerPins.setMatrixAt(i, dummy.matrix);
  }
  innerPins.instanceMatrix.needsUpdate = true;
  innerPins.computeBoundingSphere();
  root.add(innerPins);

  // 6D. Plastic Staggered Brick Ribs Split Cleanly Across TWO Non-Intersecting Depth Planes:
  //   (1) Outer Top 5 Header Rows at z = outerPlateZ + 0.009 (flush behind outer top metal slats!)
  //   (2) Recessed 4-Corner Spandrels INSIDE the Square Inham at z = inhamBackZ + 0.009 (cleanly behind wire guard!)
  const brickColsPerRow = 10;
  const headerBrickGeo = trackGeo(new THREE.BoxGeometry(0.013, rowStepY * 0.9, 0.016));
  const spandrelBrickGeo = trackGeo(new THREE.BoxGeometry(0.012, rowStepY * 0.9, 0.018));
  const headerBrickPositions: [number, number][] = [];
  const spandrelBrickPositions: [number, number][] = [];

  for (let r = 0; r < slatCount - 1; r++) {
    const yMid = grilleTopY - (r + 0.5) * rowStepY;
    const offset = r % 2 === 0 ? 0.5 : 0.0;
    const isTopHeader = r < brickRowCount;
    const cols = isTopHeader ? brickColsPerRow : 14;

    for (let c = 1; c < cols; c++) {
      const fx = isTopHeader
        ? grilleLeftX + ((c + offset) / cols) * leftZoneW
        : fanBayLeftX + ((c + offset) / cols) * fanBayW;

      if (isTopHeader) {
        if (fx > grilleLeftX + 0.04 && fx < dividerX - 0.04) {
          headerBrickPositions.push([fx, yMid]);
        }
      } else if (yMid < fanBayTopY - 0.01 && yMid > fanBayBotY + 0.01) {
        // Place staggered plastic brick ribs strictly inside the 4 recessed spandrel corners outside the circular fan shroud!
        const distFromFan = Math.hypot(fx - HP_DIMS.fanCenterX, yMid - HP_DIMS.fanCenterY);
        if (distFromFan > shroudRadius + 0.022 && fx > fanBayLeftX + 0.025 && fx < fanBayRightX - 0.025) {
          spandrelBrickPositions.push([fx, yMid]);
        }
      }
    }
  }

  const headerBricks = new THREE.InstancedMesh(headerBrickGeo, innerPlasticMat, headerBrickPositions.length);
  headerBricks.castShadow = true;
  headerBricks.receiveShadow = true;
  for (let i = 0; i < headerBrickPositions.length; i++) {
    dummy.position.set(headerBrickPositions[i][0], headerBrickPositions[i][1], outerPlateZ + 0.009);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    headerBricks.setMatrixAt(i, dummy.matrix);
  }
  headerBricks.instanceMatrix.needsUpdate = true;
  headerBricks.computeBoundingSphere();

  const spandrelBricks = new THREE.InstancedMesh(spandrelBrickGeo, innerPlasticMat, spandrelBrickPositions.length);
  spandrelBricks.castShadow = true;
  spandrelBricks.receiveShadow = true;
  for (let i = 0; i < spandrelBrickPositions.length; i++) {
    dummy.position.set(spandrelBrickPositions[i][0], spandrelBrickPositions[i][1], inhamBackZ + 0.009);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    spandrelBricks.setMatrixAt(i, dummy.matrix);
  }
  spandrelBricks.instanceMatrix.needsUpdate = true;
  spandrelBricks.computeBoundingSphere();
  root.add(headerBricks, spandrelBricks);

  // 6E. Fine Protective Vertical Polymer Wire Grid Seated Cleanly Behind the Recessed Fan-Bay Slats
  //     (strictly at z = frontZ - 0.074 -> 0.008 behind recessed slats, 0.015 ahead of recessed spandrel bricks!)
  const wireCount = 22;
  const wireH = fanBayH - 0.016;
  const wireGeo = trackGeo(new THREE.BoxGeometry(0.0055, wireH, 0.006));
  const wireMesh = new THREE.InstancedMesh(wireGeo, wireGuardMat, wireCount);
  wireMesh.castShadow = true;
  wireMesh.receiveShadow = true;
  for (let i = 0; i < wireCount; i++) {
    const u = (i + 0.5) / wireCount;
    const wx = fanBayLeftX + 0.025 + u * (fanBayW - 0.05);
    dummy.position.set(wx, fanBayCenterY, frontZ - 0.074);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    wireMesh.setMatrixAt(i, dummy.matrix);
  }
  wireMesh.instanceMatrix.needsUpdate = true;
  wireMesh.computeBoundingSphere();
  root.add(wireMesh);

  // 6F. Physical 3D Molded DAIKIN / Custom Logo Nameplate — seated strictly clear of horizontal slats (zero flicker!)
  const badgeGroup = new THREE.Group();
  badgeGroup.name = 'FrontGrilleLogoBadge';
  badgeGroup.position.set(0.0, grilleTopY - rowStepY * 1.0, frontZ + 0.002);
  root.add(badgeGroup);

  const badgePlaqueGeo = trackGeo(new THREE.BoxGeometry(1, 1, 0.01));
  const badgePlaqueMesh = new THREE.Mesh(badgePlaqueGeo, badgePlaqueMat);
  badgePlaqueMesh.castShadow = true;
  badgePlaqueMesh.receiveShadow = true;
  badgeGroup.add(badgePlaqueMesh);

  const badgeFaceGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const badgeFaceMesh = new THREE.Mesh(badgeFaceGeo, daikinBadgeMat);
  badgeFaceMesh.position.set(0, 0, 0.0055);
  badgeFaceMesh.receiveShadow = true;
  badgeGroup.add(badgeFaceMesh);

  // 6G. Physical Cast-Vinyl Laminated Outdoor Decal on Right Stamped Sheet-Metal Panel ABOVE Lower-Right Cover Plate
  //     (calibrated albedo 0xd9dee6 prevents blown-out white CG glow; metal micro-bump telegraphs softly through vinyl;
  //      clearcoat & satin roughness catch real studio softbox sweeps; depthWrite:false blends soft contact-shadow edges!)
  const sideStickerMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd9dee6,
      transparent: true,
      alphaTest: 0.004,
      depthWrite: false,
      metalness: 0.03,
      roughness: 0.34,
      roughnessMap: textures.powderCoatRoughnessMap,
      bumpMap: textures.powderCoatBump,
      bumpScale: 0.0005,
      clearcoat: 0.62,
      clearcoatRoughness: 0.2,
      specularIntensity: 0.8,
      envMapIntensity: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const sideStickerGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const sideStickerMesh = new THREE.Mesh(sideStickerGeo, sideStickerMat);
  sideStickerMesh.name = 'RightSidePanelSticker';
  // rotation.y = +PI/2 maps local +Z -> +X (outward normal) and local +X -> -Z (left-to-right when viewing right side!)
  sideStickerMesh.rotation.y = Math.PI / 2;
  sideStickerMesh.receiveShadow = true;
  sideStickerMesh.renderOrder = 2;
  sideStickerMesh.visible = false;
  root.add(sideStickerMesh);

  const applyVinylFinishMaterial = (finish: VinylFinishPreset) => {
    if (finish === 'mat') {
      sideStickerMat.roughness = 0.62;
      sideStickerMat.clearcoat = 0.14;
      sideStickerMat.clearcoatRoughness = 0.44;
      sideStickerMat.specularIntensity = 0.42;
      sideStickerMat.envMapIntensity = 0.48;
      sideStickerMat.color.setHex(0xd4dae2);
    } else if (finish === 'glans') {
      sideStickerMat.roughness = 0.18;
      sideStickerMat.clearcoat = 0.96;
      sideStickerMat.clearcoatRoughness = 0.08;
      sideStickerMat.specularIntensity = 0.96;
      sideStickerMat.envMapIntensity = 1.15;
      sideStickerMat.color.setHex(0xdde2ea);
    } else {
      // 'satijn' laminated outdoor cast vinyl (balanced realistic studio sheen)
      sideStickerMat.roughness = 0.34;
      sideStickerMat.clearcoat = 0.62;
      sideStickerMat.clearcoatRoughness = 0.2;
      sideStickerMat.specularIntensity = 0.8;
      sideStickerMat.envMapIntensity = 0.88;
      sideStickerMat.color.setHex(0xd9dee6);
    }
    sideStickerMat.needsUpdate = true;
  };

  // ============================================================================
  // Dynamic State Updates: Cabinet Finish, Custom Front Logo, Right-Side Sticker & Fan Rotation
  // ============================================================================
  const defaultBadgeBounds: BadgeBounds = { width: 0.19, height: 0.049 };
  let activeCustomLogoTexture: THREE.Texture | null = null;
  let currentLogoBaseBounds: BadgeBounds = { ...defaultBadgeBounds };
  let currentLogoTransform: LogoTransform = { ...DEFAULT_LOGO_TRANSFORM };

  const defaultSideStickerBounds: BadgeBounds = { width: 0.54, height: 0.42 };
  let activeSideStickerTexture: THREE.Texture | null = null;
  let currentSideStickerBaseBounds: BadgeBounds = { ...defaultSideStickerBounds };
  let currentSideStickerTransform: SideStickerTransform = { ...DEFAULT_SIDE_STICKER_TRANSFORM };

  const applyBadgePlacement = () => {
    const p = computeGrilleBadgePlacement(currentLogoBaseBounds, currentLogoTransform);
    badgeGroup.position.set(p.x, p.y, frontZ + 0.002);
    badgePlaqueMesh.scale.set(p.width, p.height, 1);
    badgeFaceMesh.scale.set(p.width, p.height, 1);
  };
  applyBadgePlacement();

  const applySideStickerPlacement = () => {
    const p = computeSideStickerPlacement(currentSideStickerBaseBounds, currentSideStickerTransform);
    // Seated cleanly 2.0mm proud of rightMainMesh outer face (x = rightOuterX) so zero Z-fighting
    sideStickerMesh.position.set(rightOuterX + 0.002, p.y, p.z);
    sideStickerMesh.scale.set(p.width, p.height, 1);
    applyVinylFinishMaterial(currentSideStickerTransform.vinylFinish);
  };
  applySideStickerPlacement();

  const setLogo = (texture: THREE.Texture | null, bounds?: BadgeBounds) => {
    if (activeCustomLogoTexture && activeCustomLogoTexture !== texture) {
      activeCustomLogoTexture.dispose();
    }
    activeCustomLogoTexture = texture;

    if (!texture || !bounds) {
      currentLogoBaseBounds = { ...defaultBadgeBounds };
      daikinBadgeMat.map = textures.daikinBadgeMap;
      daikinBadgeMat.emissiveMap = textures.daikinBadgeMap;
      daikinBadgeMat.emissiveIntensity = 0.04;
      daikinBadgeMat.metalness = 0.14;
      daikinBadgeMat.roughness = 0.46;
      daikinBadgeMat.needsUpdate = true;
    } else {
      currentLogoBaseBounds = { ...bounds };
      daikinBadgeMat.map = texture;
      daikinBadgeMat.emissiveMap = texture;
      daikinBadgeMat.emissiveIntensity = 0.22;
      daikinBadgeMat.metalness = 0.08;
      daikinBadgeMat.roughness = 0.44;
      daikinBadgeMat.needsUpdate = true;
    }
    applyBadgePlacement();
  };

  const setLogoTransform = (transform: LogoTransform) => {
    currentLogoTransform = { ...transform };
    applyBadgePlacement();
  };

  const setSideSticker = (texture: THREE.Texture | null, bounds?: BadgeBounds) => {
    if (activeSideStickerTexture && activeSideStickerTexture !== texture) {
      activeSideStickerTexture.dispose();
    }
    activeSideStickerTexture = texture;

    if (!texture || !bounds) {
      sideStickerMat.map = null;
      sideStickerMat.needsUpdate = true;
      sideStickerMesh.visible = false;
      return;
    }

    currentSideStickerBaseBounds = { ...bounds };
    sideStickerMat.map = texture;
    sideStickerMat.needsUpdate = true;
    sideStickerMesh.visible = true;
    applySideStickerPlacement();
  };

  const setSideStickerTransform = (transform: SideStickerTransform) => {
    currentSideStickerTransform = { ...transform };
    applySideStickerPlacement();
  };

  const setFinishColor = (hexColor: string) => {
    const pal = computeCabinetFinishPalette(hexColor);
    casingMat.color.set(pal.casingHex);
    casingMat.metalness = pal.metalness;
    casingMat.roughness = pal.roughness;
    casingMat.clearcoat = pal.clearcoat;
    casingMat.clearcoatRoughness = pal.clearcoatRoughness;
    casingMat.specularIntensity = pal.specularIntensity;
    casingMat.envMapIntensity = pal.envMapIntensity;
    casingMat.needsUpdate = true;

    frameLipMat.color.set(pal.frameLipHex);
    frameLipMat.metalness = pal.metalness;
    frameLipMat.roughness = Math.max(0.24, pal.roughness - 0.04);
    frameLipMat.clearcoat = pal.clearcoat;
    frameLipMat.clearcoatRoughness = pal.clearcoatRoughness;
    frameLipMat.specularIntensity = pal.specularIntensity;
    frameLipMat.envMapIntensity = pal.envMapIntensity * 1.05;
    frameLipMat.needsUpdate = true;
  };

  const applyState = (fanAngleRad: number, spinFactor: number, windStrength: number) => {
    // Rotate counter-clockwise when looking directly into the front grille
    fanGroup.rotation.z = fanAngleRad;
    // Subtle pure warm-orange back-glow inside circular shroud behind spinning blades
    const glowStrength = Math.min(0.48, spinFactor * (0.2 + windStrength * 0.18));
    fanCavityGlowMat.opacity = glowStrength;
  };

  const dispose = () => {
    if (activeCustomLogoTexture) {
      activeCustomLogoTexture.dispose();
      activeCustomLogoTexture = null;
    }
    if (activeSideStickerTexture) {
      activeSideStickerTexture.dispose();
      activeSideStickerTexture = null;
    }
    cavityGlowTex.dispose();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return {
    root,
    applyState,
    setFinishColor,
    setLogo,
    setLogoTransform,
    setSideSticker,
    setSideStickerTransform,
    dispose,
  };
}
