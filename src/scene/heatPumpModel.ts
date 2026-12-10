import * as THREE from 'three';
import {
  BadgeBounds,
  CABINET_COLOR_PRESETS,
  computeCabinetFinishPalette,
  computeGrilleBadgePlacement,
  DEFAULT_LOGO_TRANSFORM,
  HP_DIMS,
  LogoTransform,
} from '../simulation/heatPumpKinematics';
import { ProceduralTextureSet } from './textures';

export interface HeatPumpModelHandle {
  root: THREE.Group;
  applyState: (fanAngleRad: number, spinFactor: number, windStrength: number) => void;
  setFinishColor: (hexColor: string) => void;
  setLogo: (texture: THREE.Texture | null, bounds?: BadgeBounds) => void;
  setLogoTransform: (transform: LogoTransform) => void;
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

  // 1. Primary matte powder-coated sheet-metal cabinet casing (true deep matte black by default)
  const casingMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initialPalette.casingHex),
      metalness: initialPalette.metalness,
      roughness: initialPalette.roughness,
      clearcoat: initialPalette.clearcoat,
      clearcoatRoughness: initialPalette.clearcoatRoughness,
      specularIntensity: initialPalette.specularIntensity,
      envMapIntensity: initialPalette.envMapIntensity,
      bumpMap: textures.powderCoatBump,
      bumpScale: 0.0012,
    }),
  );

  // 2. Front perimeter bezel frame, top cap & bottom tray — strictly matched to deep black front aesthetic
  const frameLipMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initialPalette.frameLipHex),
      metalness: initialPalette.metalness,
      roughness: initialPalette.roughness,
      clearcoat: initialPalette.clearcoat,
      clearcoatRoughness: initialPalette.clearcoatRoughness,
      specularIntensity: initialPalette.specularIntensity,
      envMapIntensity: initialPalette.envMapIntensity,
      bumpMap: textures.powderCoatBump,
      bumpScale: 0.001,
    }),
  );

  // 3. Signature architectural deep matte-black horizontal louver grille & baffle polymer
  const grilleMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initialPalette.grilleHex),
      metalness: 0.02,
      roughness: 0.68,
      clearcoat: 0.0,
      specularIntensity: 0.26,
      envMapIntensity: 0.08,
      bumpMap: textures.powderCoatBump,
      bumpScale: 0.0007,
    }),
  );

  // 4. Deep matte dark interior cavity walls
  const cavityDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x040507,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.04,
    }),
  );

  // 5. Sculpted satin-black axial fan blades (authentic black polymer rotor catching subtle motion & orange airflow highlights)
  const fanBladeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b0d11,
      metalness: 0.08,
      roughness: 0.46,
      clearcoat: 0.05,
      clearcoatRoughness: 0.42,
      specularIntensity: 0.38,
      envMapIntensity: 0.18,
      side: THREE.DoubleSide,
    }),
  );

  // 6. Stepped central motor hub & shaft cap (deep matte-satin black matching reference)
  const fanHubMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x080a0d,
      metalness: 0.12,
      roughness: 0.5,
      envMapIntensity: 0.15,
      bumpMap: textures.brushedMetalBump,
      bumpScale: 0.0008,
    }),
  );

  // 7. True black powder-coated steel underside U-channel brackets & bolts
  const darkMountSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x080a0d,
      metalness: 0.14,
      roughness: 0.48,
      envMapIntensity: 0.13,
      bumpMap: textures.powderCoatBump,
      bumpScale: 0.0008,
    }),
  );

  // 7a. True deep matte-black EPDM anti-vibration foot blocks (genuinely black, never grey!)
  const rubberFootMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x06070a,
      metalness: 0.02,
      roughness: 0.84,
      envMapIntensity: 0.08,
      bumpMap: textures.rubberFootBump,
      bumpScale: 0.005,
    }),
  );

  // 7b. Subtle recessed black screw pockets & understated dark-oxide fasteners
  const screwPocketMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x030406,
      metalness: 0.04,
      roughness: 0.88,
      envMapIntensity: 0.04,
    }),
  );

  const screwHeadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c323c,
      metalness: 0.46,
      roughness: 0.46,
      envMapIntensity: 0.3,
    }),
  );

  // 7c. Understated small mounting clips along inner-left vertical border of the fan guard
  const innerPinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x525a66,
      metalness: 0.36,
      roughness: 0.48,
      envMapIntensity: 0.26,
    }),
  );

  // 9. Curved fine silver-aluminum evaporator heat-exchanger coil fins & mesh (ONLY on left/rear!)
  const coilMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.evaporatorCoilColorMap,
      bumpMap: textures.evaporatorCoilBumpMap,
      bumpScale: 0.008,
      color: 0xdce3ec,
      metalness: 0.65,
      roughness: 0.4,
      envMapIntensity: 0.92,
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

  // 11. Borderless true-black DAIKIN nameplate (matches matte-black grille with zero grey washout)
  const badgePlaqueMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x060709,
      metalness: 0.02,
      roughness: 0.72,
      clearcoat: 0.0,
      specularIntensity: 0.16,
      envMapIntensity: 0.06,
    }),
  );

  const daikinBadgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.daikinBadgeMap,
      transparent: true,
      metalness: 0.02,
      roughness: 0.74,
      envMapIntensity: 0.06,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: textures.daikinBadgeMap,
      emissiveIntensity: 0.16,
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
  // PART 1: Clearly Visible Grounded Matte-Black Support Feet + Black U-Channel Brackets
  // ============================================================================
  const footXPositions = [-0.79, 0.78];

  // Sturdy beveled matte-black trapezoidal anti-vibration support blocks (extending subtly forward so clearly visible!)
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

  // Compact black stamped U-channel mounting bracket bolted between each black foot block & cabinet bottom pan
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

    const footBracket = new THREE.Mesh(bracketGeo, darkMountSteelMat);
    footBracket.position.set(fx, 0.125, 0.0);
    footBracket.castShadow = true;
    footBracket.receiveShadow = true;
    root.add(footBracket);

    for (const bz of [bracketDepth / 2 - 0.07, -bracketDepth / 2 + 0.07]) {
      const bolt = new THREE.Mesh(boltGeo, darkMountSteelMat);
      bolt.position.set(fx, 0.148, bz);
      root.add(bolt);
    }
  }

  // Subtle underside condensate drain nozzle under cabinet bottom pan
  const drainGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.03, 0.036, 16));
  const drainMesh = new THREE.Mesh(drainGeo, darkMountSteelMat);
  drainMesh.position.set(-0.08, baseY - 0.016, 0.04);
  root.add(drainMesh);

  // ============================================================================
  // PART 2: Cabinet Top Stamped Cap, Bottom Tray, Right Panel & Front-Left Pillar
  // ============================================================================
  const plateShape = createCabinetHorizontalPlateShape(W, D);

  // Bottom metal drip tray
  const bottomTrayGeo = trackGeo(
    new THREE.ExtrudeGeometry(plateShape, {
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.008,
      bevelSegments: 4,
      curveSegments: 20,
    }),
  );
  bottomTrayGeo.rotateX(-Math.PI / 2);
  const bottomTrayMesh = new THREE.Mesh(bottomTrayGeo, frameLipMat);
  bottomTrayMesh.position.set(0, baseY, 0);
  bottomTrayMesh.castShadow = true;
  bottomTrayMesh.receiveShadow = true;
  root.add(bottomTrayMesh);

  // Overhanging stamped satin top lid cap
  const topCapGeo = trackGeo(
    new THREE.ExtrudeGeometry(plateShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.012,
      bevelSegments: 5,
      curveSegments: 20,
    }),
  );
  topCapGeo.rotateX(-Math.PI / 2);
  const topCapMesh = new THREE.Mesh(topCapGeo, frameLipMat);
  topCapMesh.position.set(0, baseY + H - 0.052, 0);
  topCapMesh.castShadow = true;
  topCapMesh.receiveShadow = true;
  root.add(topCapMesh);

  // Right satin sheet-metal side panel (enclosing compressor bay, photo 1)
  const rightSideGeo = trackGeo(new THREE.BoxGeometry(0.036, H - 0.06, D - 0.02));
  const rightSideMesh = new THREE.Mesh(rightSideGeo, casingMat);
  rightSideMesh.position.set(W / 2 - 0.018, centerY, 0);
  rightSideMesh.castShadow = true;
  rightSideMesh.receiveShadow = true;
  root.add(rightSideMesh);

  // Subtle vertical sheet-metal service seam crease on right panel (matches photo 1)
  const seamGrooveGeo = trackGeo(new THREE.BoxGeometry(0.008, H - 0.09, 0.006));
  const rightSeamMesh = new THREE.Mesh(seamGrooveGeo, cavityDarkMat);
  rightSeamMesh.position.set(W / 2 + 0.001, centerY, frontZ - 0.14);
  root.add(rightSeamMesh);

  // Rear-right sheet-metal back panel behind the compressor section
  const rearRightW = 0.34;
  const rearRightGeo = trackGeo(new THREE.BoxGeometry(rearRightW, H - 0.06, 0.032));
  const rearRightMesh = new THREE.Mesh(rearRightGeo, casingMat);
  rearRightMesh.position.set(W / 2 - rearRightW / 2, centerY, -D / 2 + 0.016);
  rearRightMesh.castShadow = true;
  rearRightMesh.receiveShadow = true;
  root.add(rearRightMesh);

  // Front-left vertical corner pillar framing the transition from black grille to curved aluminum coil (photo 3)
  const leftPillarGeo = trackGeo(new THREE.BoxGeometry(0.055, H - 0.05, 0.165));
  const leftPillarMesh = new THREE.Mesh(leftPillarGeo, casingMat);
  leftPillarMesh.position.set(-W / 2 + 0.028, centerY, frontZ - 0.082);
  leftPillarMesh.castShadow = true;
  leftPillarMesh.receiveShadow = true;
  root.add(leftPillarMesh);

  // ============================================================================
  // PART 3: Curved Left-to-Rear Aluminum Evaporator Heat-Exchanger Coil (Photo 3)
  // ============================================================================
  const coilGeo = trackGeo(createCurvedEvaporatorCoilGeometry(W, H - 0.05, D));
  const coilMesh = new THREE.Mesh(coilGeo, coilMat);
  coilMesh.position.set(0, centerY, 0);
  coilMesh.castShadow = true;
  coilMesh.receiveShadow = true;
  root.add(coilMesh);

  // Dark inner structural core behind the evaporator fins so there are zero see-through gaps
  const innerCoreGeo = trackGeo(new THREE.BoxGeometry(W - 0.22, H - 0.12, D - 0.32));
  const innerCoreMesh = new THREE.Mesh(innerCoreGeo, cavityDarkMat);
  innerCoreMesh.position.set(0.06, centerY, -0.1);
  root.add(innerCoreMesh);

  // ============================================================================
  // PART 4: Front Metallic Perimeter Bezel Frame & Recessed Baffle + Circular Shroud
  // ============================================================================
  const frameThick = 0.042;
  const frameDepth = 0.065;
  const bezelZ = frontZ - frameDepth / 2 + 0.008;

  // Top, bottom, left, and right front perimeter bezel rails
  const hRailGeo = trackGeo(new THREE.BoxGeometry(W, frameThick, frameDepth));
  const topRail = new THREE.Mesh(hRailGeo, frameLipMat);
  topRail.position.set(0, baseY + H - frameThick / 2, bezelZ);
  const botRail = new THREE.Mesh(hRailGeo, frameLipMat);
  botRail.position.set(0, baseY + frameThick / 2, bezelZ);

  const vRailGeo = trackGeo(new THREE.BoxGeometry(frameThick, H, frameDepth));
  const leftRail = new THREE.Mesh(vRailGeo, frameLipMat);
  leftRail.position.set(-W / 2 + frameThick / 2, centerY, bezelZ);
  const rightRail = new THREE.Mesh(vRailGeo, frameLipMat);
  rightRail.position.set(W / 2 - frameThick / 2, centerY, bezelZ);

  root.add(topRail, botRail, leftRail, rightRail);

  // Recessed interior front baffle wall with a clean circular cutout for the axial fan
  const innerW = W - frameThick * 2;
  const innerH = H - frameThick * 2;
  const baffleShape = new THREE.Shape();
  baffleShape.moveTo(-innerW / 2, -innerH / 2);
  baffleShape.lineTo(innerW / 2, -innerH / 2);
  baffleShape.lineTo(innerW / 2, innerH / 2);
  baffleShape.lineTo(-innerW / 2, innerH / 2);
  baffleShape.closePath();

  const fanHole = new THREE.Path();
  const holeLocalX = HP_DIMS.fanCenterX;
  const holeLocalY = HP_DIMS.fanCenterY - centerY;
  const shroudRadius = HP_DIMS.fanRadius + 0.028;
  fanHole.absarc(holeLocalX, holeLocalY, shroudRadius, 0, Math.PI * 2, true);
  baffleShape.holes.push(fanHole);

  const baffleGeo = trackGeo(new THREE.ShapeGeometry(baffleShape, 56));
  const baffleMesh = new THREE.Mesh(baffleGeo, grilleMat);
  baffleMesh.position.set(0, centerY, frontZ - 0.068);
  baffleMesh.receiveShadow = true;
  root.add(baffleMesh);

  // Sculpted Venturi Bell-Mouth Circular Fan Shroud (fills the large circular aperture like reference photo)
  const bellPts: THREE.Vector2[] = [];
  const bellSteps = 14;
  for (let i = 0; i <= bellSteps; i++) {
    const t = i / bellSteps; // 0 = rear inside cavity, 1 = front flared lip
    const flare = Math.pow(t, 2.2) * 0.044;
    const r = HP_DIMS.fanRadius + 0.01 + flare;
    const zPos = -0.18 + t * 0.215;
    bellPts.push(new THREE.Vector2(r, zPos));
  }
  const shroudGeo = trackGeo(new THREE.LatheGeometry(bellPts, 64));
  shroudGeo.rotateX(Math.PI / 2);
  const shroudMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x090b0f,
      metalness: 0.06,
      roughness: 0.55,
      clearcoat: 0.0,
      specularIntensity: 0.25,
      envMapIntensity: 0.14,
      side: THREE.DoubleSide,
    }),
  );
  const shroudMesh = new THREE.Mesh(shroudGeo, shroudMat);
  shroudMesh.position.set(HP_DIMS.fanCenterX, HP_DIMS.fanCenterY, frontZ - 0.075);
  root.add(shroudMesh);

  // Dark deep recessed circular back-chamber behind the fan + subtle radial warm amber glow disc
  const chamberBackGeo = trackGeo(new THREE.CircleGeometry(shroudRadius + 0.04, 48));
  const chamberBackMesh = new THREE.Mesh(chamberBackGeo, cavityDarkMat);
  chamberBackMesh.position.set(HP_DIMS.fanCenterX, HP_DIMS.fanCenterY, frontZ - 0.28);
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
  cavityGlowMesh.position.set(HP_DIMS.fanCenterX, HP_DIMS.fanCenterY, frontZ - 0.265);
  root.add(cavityGlowMesh);

  // Rear motor support spider struts (4 slim spokes holding motor behind fan blades)
  const strutGeo = trackGeo(new THREE.BoxGeometry(0.03, HP_DIMS.fanRadius * 1.95, 0.025));
  for (let i = 0; i < 2; i++) {
    const strut = new THREE.Mesh(strutGeo, cavityDarkMat);
    strut.position.set(HP_DIMS.fanCenterX, HP_DIMS.fanCenterY, frontZ - 0.235);
    strut.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
    root.add(strut);
  }

  // ============================================================================
  // PART 5: Authentic Daikin Altherma 4 Rotor (3 Wide Blades + Exact 3-Notched Flat Hub Ring & Deep Cup Dome!)
  // ============================================================================
  const fanGroup = new THREE.Group();
  fanGroup.name = 'AxialFanRotor';
  // Recessed cleanly at frontZ - 0.145 so max blade/hub +Z (frontZ - 0.085) stays well behind grille & wire mesh!
  fanGroup.position.set(HP_DIMS.fanCenterX, HP_DIMS.fanCenterY, frontZ - 0.145);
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

  // Exact 3-pad flat annular hub ring with 3 bold recessed radial notches 120 deg apart (image_5b3f9f86.png!)
  const hubFaceMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x101319,
      metalness: 0.1,
      roughness: 0.44,
      clearcoat: 0.04,
      specularIntensity: 0.36,
      envMapIntensity: 0.2,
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
  fanGroup.add(innerCollarMesh);

  // Smooth recessed satin-black convex center dome inside the dark circular cup (catches soft center highlight!)
  const centerDomeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0e1116,
      metalness: 0.08,
      roughness: 0.3,
      clearcoat: 0.08,
      clearcoatRoughness: 0.35,
      specularIntensity: 0.48,
      envMapIntensity: 0.24,
    }),
  );
  const hubCapGeo = trackGeo(new THREE.SphereGeometry(0.084, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.52));
  hubCapGeo.rotateX(Math.PI / 2);
  const hubCapMesh = new THREE.Mesh(hubCapGeo, centerDomeMat);
  hubCapMesh.position.set(0, 0, 0.004);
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
  // PART 6: Authentic Daikin Altherma 4 Front Grille, Brick Spandrels, Exact Screws & Badge
  // ============================================================================
  const grilleLeftX = -innerW / 2 + 0.008;
  const grilleRightX = innerW / 2 - 0.008;
  const dividerX = HP_DIMS.dividerX;
  const leftZoneW = dividerX - grilleLeftX - 0.012;
  const rightZoneW = grilleRightX - dividerX - 0.012;
  const leftZoneCenterX = grilleLeftX + leftZoneW / 2;
  const rightZoneCenterX = dividerX + 0.012 + rightZoneW / 2;

  // Inner recessed square fan-guard boundaries (matching u = 0.075..0.625 in image_a5b2d560.png!)
  const fanBayLeftX = -1.105;
  const fanBayRightX = 0.325;

  const grilleTopY = baseY + H - frameThick - 0.012;
  const grilleBotY = baseY + frameThick + 0.012;
  const grilleSpanH = grilleTopY - grilleBotY;

  const dummy = new THREE.Object3D();

  // 6A. 35 Horizontal Architectural Matte-Black Louver Slats (35 rows matching image_a5b2d560.png)
  const slatCount = 35;
  const rowStepY = grilleSpanH / (slatCount - 1);
  const leftSlatGeo = trackGeo(new THREE.BoxGeometry(leftZoneW, 0.011, 0.038));
  const rightSlatGeo = trackGeo(new THREE.BoxGeometry(rightZoneW, 0.02, 0.048));

  const leftSlats = new THREE.InstancedMesh(leftSlatGeo, grilleMat, slatCount);
  const rightSlats = new THREE.InstancedMesh(rightSlatGeo, grilleMat, slatCount);
  leftSlats.castShadow = true;
  leftSlats.receiveShadow = true;
  rightSlats.castShadow = true;
  rightSlats.receiveShadow = true;

  for (let i = 0; i < slatCount; i++) {
    const t = i / (slatCount - 1);
    const y = grilleTopY - t * grilleSpanH;

    dummy.position.set(leftZoneCenterX, y, frontZ - 0.022);
    dummy.rotation.set(0.09, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    leftSlats.setMatrixAt(i, dummy.matrix);

    dummy.position.set(rightZoneCenterX, y, frontZ - 0.024);
    dummy.rotation.set(0.08, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    rightSlats.setMatrixAt(i, dummy.matrix);
  }
  leftSlats.instanceMatrix.needsUpdate = true;
  leftSlats.computeBoundingSphere();
  rightSlats.instanceMatrix.needsUpdate = true;
  rightSlats.computeBoundingSphere();
  root.add(leftSlats, rightSlats);

  // 6B. Vertical Divider Seam + Inner Recessed Fan-Bay Side Mullions (matching image_a5b2d560.png!)
  const dividerGeo = trackGeo(new THREE.BoxGeometry(0.022, grilleSpanH + 0.02, 0.056));
  const dividerMesh = new THREE.Mesh(dividerGeo, grilleMat);
  dividerMesh.position.set(dividerX, centerY, frontZ - 0.028);
  root.add(dividerMesh);

  const fanBayH = grilleSpanH - 5 * rowStepY;
  const fanBayCenterY = grilleBotY + fanBayH / 2;
  const fanBayMullionGeo = trackGeo(new THREE.BoxGeometry(0.016, fanBayH, 0.044));
  const fanBayLeftMullion = new THREE.Mesh(fanBayMullionGeo, grilleMat);
  fanBayLeftMullion.position.set(fanBayLeftX, fanBayCenterY, frontZ - 0.026);
  const fanBayRightMullion = new THREE.Mesh(fanBayMullionGeo, grilleMat);
  fanBayRightMullion.position.set(fanBayRightX, fanBayCenterY, frontZ - 0.026);
  root.add(fanBayLeftMullion, fanBayRightMullion);

  // 6C. Exact Recessed Circular Screw Pockets + Metallic Screw Heads & Inner-Left Guard Pins (image_a5b2d560.png!)
  const topScrewY = baseY + H - 0.068;
  const midScrewY = baseY + H * 0.51;
  const botScrewY = baseY + 0.088;

  const majorScrewPositions: [number, number][] = [
    [-1.155, topScrewY], // Top-left corner
    [dividerX - 0.042, topScrewY], // Top-divider left twin
    [dividerX + 0.036, topScrewY], // Top-divider right twin
    [1.16, topScrewY], // Top-right corner
    [-1.158, midScrewY], // Mid-left outer frame
    [dividerX - 0.042, midScrewY], // Mid-divider right of fan circle
    [-1.155, botScrewY], // Bottom-left corner
    [dividerX - 0.042, botScrewY], // Bottom-divider left twin
    [dividerX + 0.036, botScrewY], // Bottom-divider right twin
    [1.16, botScrewY], // Bottom-right corner
  ];

  // Subtle recessed circular dark pocket bezel + recessed socket + understated dark-oxide screw head
  const pocketRingGeo = trackGeo(new THREE.TorusGeometry(0.015, 0.0038, 10, 18));
  const pocketWellGeo = trackGeo(new THREE.CircleGeometry(0.0145, 16));
  const screwHeadGeo = trackGeo(new THREE.CylinderGeometry(0.0052, 0.0052, 0.008, 10));
  screwHeadGeo.rotateX(Math.PI / 2);

  const pocketRings = new THREE.InstancedMesh(pocketRingGeo, grilleMat, majorScrewPositions.length);
  const pocketWells = new THREE.InstancedMesh(pocketWellGeo, screwPocketMat, majorScrewPositions.length);
  const screwHeads = new THREE.InstancedMesh(screwHeadGeo, screwHeadMat, majorScrewPositions.length);

  for (let i = 0; i < majorScrewPositions.length; i++) {
    const [sx, sy] = majorScrewPositions[i];
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);

    dummy.position.set(sx, sy, frontZ - 0.011);
    dummy.updateMatrix();
    pocketRings.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sx, sy, frontZ - 0.014);
    dummy.updateMatrix();
    pocketWells.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sx, sy, frontZ - 0.012);
    dummy.updateMatrix();
    screwHeads.setMatrixAt(i, dummy.matrix);
  }
  pocketRings.instanceMatrix.needsUpdate = true;
  pocketWells.instanceMatrix.needsUpdate = true;
  screwHeads.instanceMatrix.needsUpdate = true;
  root.add(pocketRings, pocketWells, screwHeads);

  // 3 understated tiny mounting pins along the inner-left edge of the recessed fan bay
  const innerLeftPinPositions: [number, number][] = [
    [-1.068, baseY + H * 0.83],
    [-1.068, baseY + H * 0.655],
    [-1.068, baseY + H * 0.228],
  ];
  const innerPinGeo = trackGeo(new THREE.CylinderGeometry(0.0042, 0.0042, 0.006, 10));
  innerPinGeo.rotateX(Math.PI / 2);
  const innerPins = new THREE.InstancedMesh(innerPinGeo, innerPinMat, innerLeftPinPositions.length);
  for (let i = 0; i < innerLeftPinPositions.length; i++) {
    dummy.position.set(innerLeftPinPositions[i][0], innerLeftPinPositions[i][1], frontZ - 0.016);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    innerPins.setMatrixAt(i, dummy.matrix);
  }
  innerPins.instanceMatrix.needsUpdate = true;
  root.add(innerPins);

  // 6D. Staggered Brick-Pattern Vertical Ribs across Top 5 Rows AND in the 4 Spandrel Corners Around Fan Circle!
  const brickRowCount = 5;
  const brickColsPerRow = 10;
  const brickRibGeo = trackGeo(new THREE.BoxGeometry(0.013, rowStepY * 0.94, 0.036));
  const brickPositions: [number, number][] = [];

  for (let r = 0; r < slatCount - 1; r++) {
    const yMid = grilleTopY - (r + 0.5) * rowStepY;
    const offset = r % 2 === 0 ? 0.5 : 0.0;
    const isTopHeader = r < brickRowCount;
    const cols = isTopHeader ? brickColsPerRow : 14;

    for (let c = 1; c < cols; c++) {
      const fx = isTopHeader
        ? grilleLeftX + ((c + offset) / cols) * leftZoneW
        : fanBayLeftX + ((c + offset) / cols) * (fanBayRightX - fanBayLeftX);

      if (isTopHeader) {
        if (fx > grilleLeftX + 0.04 && fx < dividerX - 0.04) {
          brickPositions.push([fx, yMid]);
        }
      } else {
        // Place staggered brick ribs cleanly in the 4 spandrel corners outside the circular fan shroud!
        const distFromFan = Math.hypot(fx - HP_DIMS.fanCenterX, yMid - HP_DIMS.fanCenterY);
        if (distFromFan > shroudRadius + 0.025 && fx > fanBayLeftX + 0.02 && fx < fanBayRightX - 0.02) {
          brickPositions.push([fx, yMid]);
        }
      }
    }
  }
  const brickRibs = new THREE.InstancedMesh(brickRibGeo, grilleMat, brickPositions.length);
  for (let i = 0; i < brickPositions.length; i++) {
    dummy.position.set(brickPositions[i][0], brickPositions[i][1], frontZ - 0.025);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    brickRibs.setMatrixAt(i, dummy.matrix);
  }
  brickRibs.instanceMatrix.needsUpdate = true;
  brickRibs.computeBoundingSphere();
  root.add(brickRibs);

  // 6E. Fine Protective Vertical Wire Grid Bars spanning cleanly over the Recessed Fan Bay
  const wireCount = 22;
  const wireH = grilleSpanH - brickRowCount * rowStepY - 0.015;
  const wireCenterY = grilleBotY + wireH / 2 + 0.005;
  const wireGeo = trackGeo(new THREE.BoxGeometry(0.0055, wireH, 0.012));
  const wireMesh = new THREE.InstancedMesh(wireGeo, grilleMat, wireCount);
  for (let i = 0; i < wireCount; i++) {
    const u = (i + 0.5) / wireCount;
    const wx = fanBayLeftX + 0.02 + u * (fanBayRightX - fanBayLeftX - 0.04);
    dummy.position.set(wx, wireCenterY, frontZ - 0.032);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    wireMesh.setMatrixAt(i, dummy.matrix);
  }
  wireMesh.instanceMatrix.needsUpdate = true;
  wireMesh.computeBoundingSphere();
  root.add(wireMesh);

  // 6F. Borderless Gunmetal DAIKIN / Custom Logo Plate — tucked cleanly into row 2 of the top brick band!
  const badgeGroup = new THREE.Group();
  badgeGroup.name = 'FrontGrilleLogoBadge';
  badgeGroup.position.set(0.0, grilleTopY - rowStepY * 1.0, frontZ + 0.005);
  root.add(badgeGroup);

  const badgePlaqueGeo = trackGeo(new THREE.BoxGeometry(1, 1, 0.005));
  const badgePlaqueMesh = new THREE.Mesh(badgePlaqueGeo, badgePlaqueMat);
  badgePlaqueMesh.castShadow = false;
  badgePlaqueMesh.receiveShadow = true;
  badgeGroup.add(badgePlaqueMesh);

  const badgeFaceGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const badgeFaceMesh = new THREE.Mesh(badgeFaceGeo, daikinBadgeMat);
  badgeFaceMesh.position.set(0, 0, 0.0034);
  badgeGroup.add(badgeFaceMesh);

  // ============================================================================
  // Dynamic State Updates: Cabinet Finish, Custom Logo & Fan Rotation
  // ============================================================================
  const defaultBadgeBounds: BadgeBounds = { width: 0.19, height: 0.049 };
  let activeCustomLogoTexture: THREE.Texture | null = null;
  let currentLogoBaseBounds: BadgeBounds = { ...defaultBadgeBounds };
  let currentLogoTransform: LogoTransform = { ...DEFAULT_LOGO_TRANSFORM };

  const applyBadgePlacement = () => {
    const p = computeGrilleBadgePlacement(currentLogoBaseBounds, currentLogoTransform);
    badgeGroup.position.set(p.x, p.y, frontZ + 0.005);
    badgePlaqueMesh.scale.set(p.width, p.height, 1);
    badgeFaceMesh.scale.set(p.width, p.height, 1);
  };
  applyBadgePlacement();

  const setLogo = (texture: THREE.Texture | null, bounds?: BadgeBounds) => {
    if (activeCustomLogoTexture && activeCustomLogoTexture !== texture) {
      activeCustomLogoTexture.dispose();
    }
    activeCustomLogoTexture = texture;

    if (!texture || !bounds) {
      currentLogoBaseBounds = { ...defaultBadgeBounds };
      daikinBadgeMat.map = textures.daikinBadgeMap;
      daikinBadgeMat.emissiveMap = textures.daikinBadgeMap;
      daikinBadgeMat.emissiveIntensity = 0.16;
      daikinBadgeMat.metalness = 0.02;
      daikinBadgeMat.roughness = 0.74;
      daikinBadgeMat.needsUpdate = true;
    } else {
      currentLogoBaseBounds = { ...bounds };
      daikinBadgeMat.map = texture;
      daikinBadgeMat.emissiveMap = texture;
      daikinBadgeMat.emissiveIntensity = 0.45;
      daikinBadgeMat.metalness = 0.06;
      daikinBadgeMat.roughness = 0.44;
      daikinBadgeMat.needsUpdate = true;
    }
    applyBadgePlacement();
  };

  const setLogoTransform = (transform: LogoTransform) => {
    currentLogoTransform = { ...transform };
    applyBadgePlacement();
  };

  const setFinishColor = (hexColor: string) => {
    const pal = computeCabinetFinishPalette(hexColor);
    casingMat.color.set(pal.casingHex);
    casingMat.metalness = pal.metalness;
    casingMat.roughness = pal.roughness;
    casingMat.clearcoat = pal.clearcoat;
    casingMat.specularIntensity = pal.specularIntensity;
    casingMat.envMapIntensity = pal.envMapIntensity;
    casingMat.needsUpdate = true;

    frameLipMat.color.set(pal.frameLipHex);
    frameLipMat.metalness = pal.metalness;
    frameLipMat.roughness = pal.roughness;
    frameLipMat.clearcoat = pal.clearcoat;
    frameLipMat.specularIntensity = pal.specularIntensity;
    frameLipMat.envMapIntensity = pal.envMapIntensity;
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
    dispose,
  };
}
