import * as THREE from 'three';
import {
  clamp,
  computeFanWindCurvePoints,
  HP_DIMS,
  smoothstep,
} from '../simulation/heatPumpKinematics';

export interface FanWindSystemHandle {
  group: THREE.Group;
  setWarmLightScale: (scale: number) => void;
  update: (
    spinFactor: number,
    windStrength: number,
    elapsedSec: number,
    dt: number,
  ) => void;
  dispose: () => void;
}

/**
 * Swirling Circular-Fan Orange Airflow System for the Daikin Altherma 4 Outdoor Unit:
 * 1) 2 nested soft volumetric conical thermal mist shells emerging directly from the circular
 *    axial fan opening, scrolling gentle helical FBM warm-orange puffs (zero harsh seams!).
 * 2) 10 delicate, softly feathered helical orange streamlines spiraling forward out of the
 *    rotating 3-blade fan annulus, matching the propeller's rotation direction.
 * 3) Subtle warm orange bounce light illuminating the matte-black horizontal louver slats & floor.
 */
const STREAMLINE_COUNT = 10;
const LENGTH_SEGMENTS = 64;
const CROSS_VERTS = 5;

const _p0 = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _side = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _upAlt = new THREE.Vector3(1, 0, 0);
const _normal = new THREE.Vector3();
const _rotSide = new THREE.Vector3();
const _rotNorm = new THREE.Vector3();

interface HelicalStreamline {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  controlPoints: THREE.Vector3[];
  curve: THREE.CatmullRomCurve3;
  baseWidth: number;
  camberDepth: number;
  rollBase: number;
  twistRate: number;
}

const STREAMLINE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vNormalView = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const STREAMLINE_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  uniform float uTime;
  uniform float uOpacity;
  uniform float uSpeed;
  uniform float uPhase;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.123);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    // Organic rolling orange air pulses driven by smoothly integrated flowPhase (accelerates from 0 to selected speed!)
    float flow = vUv.x * 1.65 - uTime + uPhase;
    float gustA = 0.5 + 0.5 * sin(flow * 6.2831853);
    float gustB = vnoise(vec2(vUv.x * 4.2 - uTime * 1.35 + uPhase, vUv.y * 2.4));
    float gust = smoothstep(0.12, 0.92, gustA * 0.6 + gustB * 0.4);

    float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float sheen = pow(1.0 - ndotv, 1.7);

    // True warm tangerine-orange palette (higher green channel prevents reddish ACESFilmic shift!)
    vec3 deepOrange  = vec3(1.00, 0.48, 0.04);
    vec3 brightAmber = vec3(1.00, 0.66, 0.14);
    vec3 warmGold    = vec3(1.00, 0.85, 0.42);

    vec3 col = mix(deepOrange, brightAmber, smoothstep(0.05, 0.55, vUv.x));
    col = mix(col, warmGold, gust * 0.36 + sheen * 0.26);

    // Ultra-soft Gaussian cross-section feathering (airy silk, never hard plastic tape)
    float crossBell = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
    crossBell = pow(crossBell, 2.4);

    // Smooth emergence out of the black horizontal grille & long airy dissipation
    float entryFade = smoothstep(0.0, 0.16, vUv.x);
    float tailFade = pow(1.0 - smoothstep(0.24, 1.0, vUv.x), 1.65);

    float alpha = crossBell * entryFade * tailFade * mix(0.22, 1.0, gust) * uOpacity;
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(col * clamp(alpha, 0.0, 0.46), clamp(alpha, 0.0, 0.46));
  }
`;

const PLUME_CONE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vNormalView = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PLUME_CONE_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  uniform float uTime;
  uniform float uOpacity;
  uniform float uSpeed;
  uniform float uPhase;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.123);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.54;
    for (int i = 0; i < 3; i++) {
      v += a * vnoise(p);
      p = p * 2.04 + vec2(7.3, 3.9);
      a *= 0.48;
    }
    return v;
  }

  void main() {
    // vUv.y = 0 at fan grille -> 1 far forward; uTime is smoothly integrated flowPhase
    float ang = vUv.x * 6.2831853;
    float swirl = ang - vUv.y * 3.1 - uTime * 1.45 + uPhase;
    // Periodic coordinates around the cylinder prevent any UV seam line!
    vec2 periodicUv = vec2(cos(swirl) * 1.4 + sin(swirl) * 0.4, vUv.y * 3.2 - uTime * 1.25);

    float n1 = fbm(periodicUv);
    float n2 = fbm(periodicUv * 1.6 + vec2(sin(swirl), n1 * 0.8));
    float streaks = 0.5 + 0.5 * sin(swirl * 3.0 + n1 * 2.2);
    float vapor = smoothstep(0.18, 0.86, n1 * 0.45 + n2 * 0.35 + streaks * 0.2);

    // Soft grazing silhouette fade so cone edges look like volumetric air rather than a geometric tube
    float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float softEdge = pow(smoothstep(0.04, 0.65, ndotv), 0.7);

    float entryFade = smoothstep(0.0, 0.14, vUv.y);
    float tailFade = pow(1.0 - smoothstep(0.18, 0.98, vUv.y), 1.6);

    // Warm vibrant orange mist (never red!)
    vec3 warmCore = vec3(1.00, 0.50, 0.05);
    vec3 softAmber = vec3(1.00, 0.72, 0.24);
    vec3 col = mix(warmCore, softAmber, smoothstep(0.08, 0.72, vUv.y) * 0.55 + n2 * 0.45);

    float alpha = softEdge * entryFade * tailFade * (0.25 + 0.75 * vapor) * uOpacity;
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(col * clamp(alpha, 0.0, 0.26), clamp(alpha, 0.0, 0.26));
  }
`;

function createCamberedStreamlineGeo(): THREE.BufferGeometry {
  const vertexCount = (LENGTH_SEGMENTS + 1) * CROSS_VERTS;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices: number[] = [];

  for (let s = 0; s <= LENGTH_SEGMENTS; s++) {
    const u = s / LENGTH_SEGMENTS;
    for (let c = 0; c < CROSS_VERTS; c++) {
      const v = c / (CROSS_VERTS - 1);
      const vi = s * CROSS_VERTS + c;
      uvs[vi * 2 + 0] = u;
      uvs[vi * 2 + 1] = v;
    }

    if (s < LENGTH_SEGMENTS) {
      for (let c = 0; c < CROSS_VERTS - 1; c++) {
        const a = s * CROSS_VERTS + c;
        const b = a + 1;
        const d = (s + 1) * CROSS_VERTS + c;
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Open-ended conical frustum aligned along +Z (z = 0 at fan grille -> z = 1 far forward),
 * with UV.y = 0 at fan opening and UV.y = 1 at far tip.
 */
function createAxialPlumeConeGeo(startRadius: number, endRadius: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(endRadius, startRadius, 1.0, 44, 24, true);
  // Cylinder default axis is Y (-0.5..+0.5): rotate +PI/2 around X so -Y -> -Z and +Y -> +Z
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, 0.5);
  return geo;
}

export function createFanOrangeWindSystem(): FanWindSystemHandle {
  const group = new THREE.Group();
  group.name = 'FanOrangeWindSystem';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Two nested volumetric swirling orange mist cones emerging directly from the circular fan opening
  const plumeShells: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; baseScaleZ: number }[] = [];
  const shellConfigs = [
    { startR: HP_DIMS.fanRadius * 0.52, endR: HP_DIMS.fanRadius * 0.92, scaleZ: 1.85, phase: 0.0 },
    { startR: HP_DIMS.fanRadius * 0.84, endR: HP_DIMS.fanRadius * 1.24, scaleZ: 2.15, phase: 2.3 },
  ];

  for (let i = 0; i < shellConfigs.length; i++) {
    const cfg = shellConfigs[i];
    const geo = createAxialPlumeConeGeo(cfg.startR, cfg.endR);
    geometries.push(geo);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uSpeed: { value: 1 },
        uPhase: { value: cfg.phase },
      },
      vertexShader: PLUME_CONE_VERTEX_SHADER,
      fragmentShader: PLUME_CONE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    materials.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(HP_DIMS.fanCenterX, HP_DIMS.fanCenterY, HP_DIMS.frontGrilleZ - 0.03);
    mesh.renderOrder = 4 + i;
    mesh.frustumCulled = false;
    group.add(mesh);
    plumeShells.push({ mesh, mat, baseScaleZ: cfg.scaleZ });
  }

  // 2. 10 Delicate Helical Aerodynamic Orange Streamlines spiraling gently from the rotating fan blades
  const streamlines: HelicalStreamline[] = [];
  for (let i = 0; i < STREAMLINE_COUNT; i++) {
    const geo = createCamberedStreamlineGeo();
    geometries.push(geo);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uSpeed: { value: 1 },
        uPhase: { value: i * 0.63 },
      },
      vertexShader: STREAMLINE_VERTEX_SHADER,
      fragmentShader: STREAMLINE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    materials.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 6;
    mesh.frustumCulled = false;
    group.add(mesh);

    const controlPoints = Array.from({ length: 10 }, () => new THREE.Vector3());
    const curve = new THREE.CatmullRomCurve3(controlPoints, false, 'centripetal', 0.5);

    streamlines.push({
      mesh,
      geometry: geo,
      material: mat,
      controlPoints,
      curve,
      baseWidth: 0.068 + (i % 3) * 0.018,
      camberDepth: 0.016,
      rollBase: (i / STREAMLINE_COUNT) * Math.PI * 2,
      twistRate: 0.65,
    });
  }

  // 3. Pure warm orange airflow bounce light illuminating the horizontal black grille slats & studio floor
  const warmGlowLight = new THREE.PointLight(0xff9426, 0, 5.4, 1.85);
  warmGlowLight.position.set(HP_DIMS.fanCenterX, HP_DIMS.fanCenterY, HP_DIMS.frontGrilleZ + 0.52);
  group.add(warmGlowLight);

  let warmLightScale = 1.0;
  let integratedFlowPhase = 0;
  const setWarmLightScale = (scale: number) => {
    warmLightScale = clamp(scale, 0.2, 1.5);
  };

  const updateStreamlineGeometry = (sl: HelicalStreamline, spinScale: number) => {
    const posAttr = sl.geometry.attributes.position as THREE.BufferAttribute;
    const normAttr = sl.geometry.attributes.normal as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const normArr = normAttr.array as Float32Array;

    const widthScale = 0.45 + 0.55 * spinScale;

    for (let s = 0; s <= LENGTH_SEGMENTS; s++) {
      const t = s / LENGTH_SEGMENTS;
      sl.curve.getPoint(t, _p0);
      sl.curve.getTangent(t, _tangent).normalize();

      const refUp = Math.abs(_tangent.y) > 0.92 ? _upAlt : _up;
      _side.crossVectors(_tangent, refUp).normalize();
      _normal.crossVectors(_side, _tangent).normalize();

      const angle = sl.rollBase + t * sl.twistRate;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      _rotSide
        .set(
          _side.x * cosA + _normal.x * sinA,
          _side.y * cosA + _normal.y * sinA,
          _side.z * cosA + _normal.z * sinA,
        )
        .normalize();

      _rotNorm
        .set(
          -_side.x * sinA + _normal.x * cosA,
          -_side.y * sinA + _normal.y * cosA,
          -_side.z * sinA + _normal.z * cosA,
        )
        .normalize();

      const taper =
        Math.pow(smoothstep(0.0, 0.22, t), 0.72) *
        Math.pow(1.0 - smoothstep(0.42, 1.0, t), 0.8);
      const halfW = sl.baseWidth * widthScale * (0.28 + 1.15 * taper);
      const camber = sl.camberDepth * widthScale * (0.35 + 0.85 * taper);

      for (let c = 0; c < CROSS_VERTS; c++) {
        const vNorm = (c / (CROSS_VERTS - 1)) * 2 - 1;
        const arch = (1 - vNorm * vNorm) * camber;

        const vi = (s * CROSS_VERTS + c) * 3;
        posArr[vi + 0] = _p0.x + _rotSide.x * (vNorm * halfW) + _rotNorm.x * arch;
        posArr[vi + 1] = _p0.y + _rotSide.y * (vNorm * halfW) + _rotNorm.y * arch;
        posArr[vi + 2] = _p0.z + _rotSide.z * (vNorm * halfW) + _rotNorm.z * arch;

        const slopeTilt = vNorm * 0.4;
        const nx = _rotNorm.x + _rotSide.x * slopeTilt;
        const ny = _rotNorm.y + _rotSide.y * slopeTilt;
        const nz = _rotNorm.z + _rotSide.z * slopeTilt;
        const invLen = 1 / Math.hypot(nx, ny, nz);
        normArr[vi + 0] = nx * invLen;
        normArr[vi + 1] = ny * invLen;
        normArr[vi + 2] = nz * invLen;
      }
    }

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
  };

  const update = (
    spinFactor: number,
    windStrength: number,
    _elapsedSec: number,
    dt: number,
  ) => {
    const visibility = smoothstep(0.08, 0.92, spinFactor) * clamp(windStrength / 0.72, 0, 1.45);
    const isVisible = visibility > 0.008;
    group.visible = isVisible;

    warmGlowLight.intensity = spinFactor * (1.15 + windStrength * 1.1) * warmLightScale;

    if (!isVisible) return;

    // Integrate flow phase proportional to current live windStrength so airflow visibly accelerates from slow -> selected speed!
    const effectiveSpeed = 0.08 + windStrength * 0.88;
    integratedFlowPhase += Math.max(0, dt) * effectiveSpeed;
    const reachScale = 0.35 + 0.65 * clamp(windStrength, 0.15, 1.5);

    // 1. Update nested volumetric mist cones
    const coneOpacity = clamp(visibility * 0.24, 0, 0.3);
    for (const shell of plumeShells) {
      shell.mesh.scale.set(1, 1, shell.baseScaleZ * reachScale * (0.3 + 0.7 * spinFactor));
      shell.mat.uniforms.uTime.value = integratedFlowPhase;
      shell.mat.uniforms.uOpacity.value = coneOpacity;
      shell.mat.uniforms.uSpeed.value = effectiveSpeed;
    }

    // 2. Update helical orange streamlines spiraling out of the rotating fan
    const streamOpacity = clamp(visibility * 0.46, 0, 0.56);
    for (let i = 0; i < STREAMLINE_COUNT; i++) {
      const sl = streamlines[i];
      const pts = computeFanWindCurvePoints(
        i,
        STREAMLINE_COUNT,
        spinFactor,
        windStrength,
        integratedFlowPhase,
      );
      for (let k = 0; k < pts.length; k++) {
        sl.controlPoints[k].set(pts[k].x, pts[k].y, pts[k].z);
      }

      updateStreamlineGeometry(sl, spinFactor);
      sl.material.uniforms.uTime.value = integratedFlowPhase;
      sl.material.uniforms.uOpacity.value = streamOpacity;
      sl.material.uniforms.uSpeed.value = effectiveSpeed;
    }
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return { group, setWarmLightScale, update, dispose };
}
