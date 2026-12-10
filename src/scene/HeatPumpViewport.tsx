import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  CameraPreset,
  CinematicShotId,
  computeCinematicSequenceFrame,
  computeIdleShowcaseCamera,
  computeStudioLightingForCabinet,
  createInitialHeatPumpSimState,
  HeatPumpControlTarget,
  HP_DIMS,
  LogoTransform,
  SideStickerTransform,
  stepHeatPumpSimulation,
  StudioLightSettings,
} from '../simulation/heatPumpKinematics';
import { createFanOrangeWindSystem } from './fanWindSystem';
import { buildDaikinAltherma4Model, HeatPumpModelHandle } from './heatPumpModel';
import {
  createCustomLogoTexture,
  LoadedStickerSource,
  loadSideStickerSource,
  renderVinylStickerTexture,
} from './logoTexture';
import { createProceduralTextures } from './textures';

export interface HeatPumpViewportProps {
  controlTarget: HeatPumpControlTarget;
  cameraPreset: CameraPreset;
  cameraPresetSeq: number;
  cabinetColor: string;
  studioLight: StudioLightSettings;
  logoFile: File | null;
  logoTransform: LogoTransform;
  sideStickerFile: File | null;
  sideStickerTransform: SideStickerTransform;
  onLiveRpmChange?: (rpm: number) => void;
  onLogoStatusChange?: (status: 'default' | 'loaded' | 'error') => void;
  onSideStickerStatusChange?: (status: 'none' | 'loaded' | 'error') => void;
  onCinemaShotChange?: (shotId: CinematicShotId | null) => void;
  onUserOrbitStart?: () => void;
}

interface CameraGoal {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

interface StudioRigHandles {
  renderer: THREE.WebGLRenderer;
  isSoftwareGl: boolean;
  hemiLight: THREE.HemisphereLight;
  keyLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  rightKickerLight: THREE.DirectionalLight;
  frontFillLight: THREE.DirectionalLight;
  softboxLight: THREE.RectAreaLight | null;
  sideStripLight: THREE.RectAreaLight | null;
  shadowCatcherMat: THREE.ShadowMaterial;
  shadowCatcherMesh: THREE.Mesh;
  setWarmLightScale: (scale: number) => void;
}

function applyStudioLightingToRig(
  rig: StudioRigHandles,
  hexColor: string,
  studioLight: StudioLightSettings,
): void {
  const cfg = computeStudioLightingForCabinet(hexColor, studioLight.lightIntensity);
  rig.renderer.toneMappingExposure = cfg.exposure;
  rig.hemiLight.intensity = cfg.hemiIntensity;
  rig.hemiLight.color.set(cfg.hemiSkyHex);
  rig.hemiLight.groundColor.set(cfg.hemiGroundHex);
  rig.keyLight.intensity = cfg.keyIntensity;
  rig.keyLight.color.set(cfg.keyColorHex);
  rig.keyLight.position.set(...cfg.keyPos);
  rig.rimLight.intensity = cfg.rimIntensity;
  rig.rimLight.color.set(cfg.rimColorHex);
  rig.rightKickerLight.intensity = cfg.rightKickerIntensity;
  rig.rightKickerLight.color.set(cfg.rightKickerColorHex);
  rig.frontFillLight.intensity = cfg.frontFillIntensity;
  rig.setWarmLightScale(cfg.warmGlowScale);
  if (rig.softboxLight) {
    rig.softboxLight.intensity = cfg.softboxIntensity;
    rig.softboxLight.color.set(cfg.keyColorHex);
  }
  if (rig.sideStripLight) {
    rig.sideStripLight.intensity = cfg.softboxIntensity * 0.82;
    rig.sideStripLight.color.set(cfg.rightKickerColorHex);
  }

  const shadowAmt = Math.max(0, Math.min(1, studioLight.shadowStrength));
  rig.keyLight.castShadow = !rig.isSoftwareGl && shadowAmt > 0.01;
  rig.shadowCatcherMesh.visible = !rig.isSoftwareGl && shadowAmt > 0.01;
  rig.shadowCatcherMat.opacity = shadowAmt * 0.72;
}

const CENTER_Y = HP_DIMS.cabinetCenterY - 0.04;

const CAMERA_PRESETS: Record<
  Exclude<CameraPreset, 'idle' | 'cinema'>,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  // Iconic front-left 3/4 showcasing curved aluminum coil, horizontal black louver grille, rotating fan & orange airflow
  hero: {
    pos: [-3.1, 1.52, 4.45],
    target: [-0.06, CENTER_Y, 0.22],
  },
  // Straight architectural front elevation matching Daikin Altherma 4 catalog symmetry
  front: {
    pos: [0.0, 1.36, 4.95],
    target: [0.0, CENTER_Y, 0.2],
  },
  // Left-oblique side elevation showing the curved evaporator coil & forward-projecting swirling orange jet
  side: {
    pos: [-4.55, 1.48, 2.25],
    target: [-0.1, CENTER_Y, 0.45],
  },
  // Clean right-side showcase framing the stamped right compressor panel, lower cover plate & sticker zone above it
  right: {
    pos: [4.25, 1.4, 1.15],
    target: [1.18, CENTER_Y, -0.06],
  },
  // Intimate close-up on the circular rotating 3-blade fan, horizontal grille & brushed DAIKIN badge
  fan: {
    pos: [-1.42, 1.24, 2.85],
    target: [HP_DIMS.fanCenterX + 0.08, HP_DIMS.fanCenterY + 0.08, 0.35],
  },
};

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function HeatPumpViewport({
  controlTarget,
  cameraPreset,
  cameraPresetSeq,
  cabinetColor,
  studioLight,
  logoFile,
  logoTransform,
  sideStickerFile,
  sideStickerTransform,
  onLiveRpmChange,
  onLogoStatusChange,
  onSideStickerStatusChange,
  onCinemaShotChange,
  onUserOrbitStart,
}: HeatPumpViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlTargetRef = useRef<HeatPumpControlTarget>(controlTarget);
  const onLiveRpmChangeRef = useRef(onLiveRpmChange);
  const onLogoStatusChangeRef = useRef(onLogoStatusChange);
  const onSideStickerStatusChangeRef = useRef(onSideStickerStatusChange);
  const onCinemaShotChangeRef = useRef(onCinemaShotChange);
  const onUserOrbitStartRef = useRef(onUserOrbitStart);
  const cabinetColorRef = useRef<string>(cabinetColor);
  const studioLightRef = useRef<StudioLightSettings>(studioLight);
  const logoTransformRef = useRef<LogoTransform>(logoTransform);
  const sideStickerTransformRef = useRef<SideStickerTransform>(sideStickerTransform);
  const sideStickerSourceRef = useRef<LoadedStickerSource | null>(null);
  const cameraPresetRef = useRef<CameraPreset>(cameraPreset);
  const idleActiveRef = useRef<boolean>(cameraPreset === 'idle');
  const cinemaActiveRef = useRef<boolean>(cameraPreset === 'cinema');
  const idleClockRef = useRef<number>(0);
  const cinemaClockRef = useRef<number>(0);
  const lastReportedShotRef = useRef<CinematicShotId | null>(null);
  const lastHandledPresetSeqRef = useRef<number>(cameraPresetSeq);
  const cameraGoalRef = useRef<CameraGoal | null>(null);
  const modelRef = useRef<HeatPumpModelHandle | null>(null);
  const studioRigRef = useRef<StudioRigHandles | null>(null);
  const maxAnisoRef = useRef<number>(8);
  const [webglError, setWebglError] = useState(false);

  controlTargetRef.current = controlTarget;
  onLiveRpmChangeRef.current = onLiveRpmChange;
  onLogoStatusChangeRef.current = onLogoStatusChange;
  onSideStickerStatusChangeRef.current = onSideStickerStatusChange;
  onCinemaShotChangeRef.current = onCinemaShotChange;
  onUserOrbitStartRef.current = onUserOrbitStart;
  cabinetColorRef.current = cabinetColor;
  studioLightRef.current = studioLight;
  logoTransformRef.current = logoTransform;
  sideStickerTransformRef.current = sideStickerTransform;
  cameraPresetRef.current = cameraPreset;

  // Apply user-imported custom logo onto the front grille nameplate plaque without remounting WebGL
  useEffect(() => {
    const model = modelRef.current;
    if (!model) return;

    if (!logoFile) {
      model.setLogo(null);
      onLogoStatusChangeRef.current?.('default');
      return;
    }

    let cancelled = false;
    createCustomLogoTexture(logoFile, maxAnisoRef.current)
      .then(({ texture, bounds }) => {
        if (cancelled) {
          texture.dispose();
          return;
        }
        modelRef.current?.setLogo(texture, bounds);
        onLogoStatusChangeRef.current?.('loaded');
      })
      .catch(() => {
        if (!cancelled) {
          onLogoStatusChangeRef.current?.('error');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [logoFile]);

  // Live badge position & size updates
  useEffect(() => {
    modelRef.current?.setLogoTransform(logoTransform);
  }, [logoTransform]);

  // Decode user-imported right-side sticker image once and apply rounded laminated vinyl decal
  useEffect(() => {
    const model = modelRef.current;
    if (!model) return;

    if (!sideStickerFile) {
      sideStickerSourceRef.current = null;
      model.setSideSticker(null);
      onSideStickerStatusChangeRef.current?.('none');
      return;
    }

    let cancelled = false;
    loadSideStickerSource(sideStickerFile)
      .then((source) => {
        if (cancelled) return;
        sideStickerSourceRef.current = source;
        const tex = renderVinylStickerTexture(
          source.image,
          maxAnisoRef.current,
          sideStickerTransformRef.current.cornerRadiusPct,
        );
        modelRef.current?.setSideSticker(tex, source.bounds);
        onSideStickerStatusChangeRef.current?.('loaded');
      })
      .catch(() => {
        if (!cancelled) {
          sideStickerSourceRef.current = null;
          onSideStickerStatusChangeRef.current?.('error');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sideStickerFile]);

  // Instant live re-render when the user adjusts rounded corners (cornerRadiusPct)
  useEffect(() => {
    const source = sideStickerSourceRef.current;
    const model = modelRef.current;
    if (!source || !model) return;
    const tex = renderVinylStickerTexture(
      source.image,
      maxAnisoRef.current,
      sideStickerTransform.cornerRadiusPct,
    );
    model.setSideSticker(tex, source.bounds);
  }, [sideStickerTransform.cornerRadiusPct]);

  // Live right-side sticker position, size & vinyl finish sheen updates
  useEffect(() => {
    modelRef.current?.setSideStickerTransform(sideStickerTransform);
  }, [sideStickerTransform]);

  // Live cabinet finish, light intensity & shadow strength updates without remounting WebGL
  useEffect(() => {
    modelRef.current?.setFinishColor(cabinetColor);
    if (studioRigRef.current) {
      applyStudioLightingToRig(studioRigRef.current, cabinetColor, studioLight);
    }
  }, [cabinetColor, studioLight]);

  // Smooth camera preset transitions, idle pendulum, or continuous 36s cinema glide
  useEffect(() => {
    const explicitSelect = cameraPresetSeq !== lastHandledPresetSeqRef.current;
    lastHandledPresetSeqRef.current = cameraPresetSeq;

    if (cameraPreset === 'cinema') {
      cinemaActiveRef.current = true;
      idleActiveRef.current = false;
      cameraGoalRef.current = null;
      if (explicitSelect) {
        cinemaClockRef.current = 0;
      }
      return;
    }

    cinemaActiveRef.current = false;
    if (lastReportedShotRef.current !== null) {
      lastReportedShotRef.current = null;
      onCinemaShotChangeRef.current?.(null);
    }

    if (cameraPreset === 'idle') {
      idleActiveRef.current = true;
      cameraGoalRef.current = null;
      if (explicitSelect) {
        idleClockRef.current = 1.2;
      }
      return;
    }

    idleActiveRef.current = false;
    if (!explicitSelect) {
      return;
    }

    const preset = CAMERA_PRESETS[cameraPreset];
    cameraGoalRef.current = {
      position: new THREE.Vector3(...preset.pos),
      target: new THREE.Vector3(...preset.target),
    };
  }, [cameraPreset, cameraPresetSeq]);

  // Mount Three.js WebGL scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const handleContextRestored = () => {
      setWebglError(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // --- Seamless Deep Obsidian Dark Architectural Studio ---
    const scene = new THREE.Scene();
    const bgHex = 0x05070b;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 10.5, 24);

    // Mandatory procedural studio environment map customized into a HIGH-CONTRAST DARK STUDIO
    // (obsidian walls keep black metal truly deep black, while bright linear lightbanks create gleaming metallic sweeps!)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envExtras: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
    roomEnv.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mat = mesh.material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
        if ('emissive' in mat && mat.emissive && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.5) {
          mat.emissiveIntensity *= 0.42;
        } else if ('color' in mat && mat.color) {
          // Darken default white RoomEnvironment walls to obsidian so black steel never reflects milky grey!
          mat.color.setHex(0x06080d);
        }
      }
    });

    const addStudioStrip = (
      w: number,
      h: number,
      pos: [number, number, number],
      look: [number, number, number],
      rgb: [number, number, number],
    ) => {
      const geo = new THREE.PlaneGeometry(w, h);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(rgb[0], rgb[1], rgb[2]),
        side: THREE.DoubleSide,
      });
      const strip = new THREE.Mesh(geo, mat);
      strip.position.set(...pos);
      strip.lookAt(...look);
      roomEnv.add(strip);
      envExtras.push({ geo, mat });
    };

    // 1. Overhead linear automotive softbox — sweeps liquid metallic highlight across top cap & louver edges
    addStudioStrip(11.5, 2.2, [0.5, 9.2, 1.8], [0, 0, 0], [4.4, 4.7, 5.2]);
    // 2. Right-front tall architectural studio strip — sweeps sharp graduated reflection across right steel panel & bezel
    addStudioStrip(2.1, 10.2, [8.8, 4.0, 5.2], [0, 1.2, 0], [3.6, 3.9, 4.5]);
    // 3. Left-rear rim strip — catches curved silver aluminum evaporator coil & left vertical metallic pillar
    addStudioStrip(2.4, 9.6, [-9.0, 4.4, -3.4], [0, 1.2, 0], [4.0, 4.5, 5.4]);
    // 4. Subtle warm-amber low horizon kicker for realistic dimensional depth on metallic edges
    addStudioStrip(7.0, 1.2, [-1.8, 1.3, 9.0], [0, 1.1, 0], [0.85, 0.58, 0.36]);

    const envTarget = pmremGenerator.fromScene(roomEnv, 0.035);
    scene.environment = envTarget.texture;
    for (const extra of envExtras) {
      extra.geo.dispose();
      extra.mat.dispose();
    }
    roomEnv.dispose();
    pmremGenerator.dispose();

    // --- Camera & Full 360-degree Freestanding OrbitControls ---
    const camera = new THREE.PerspectiveCamera(33.5, width / height, 0.25, 45);
    const initialPreset = CAMERA_PRESETS.hero;
    camera.position.set(...initialPreset.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialPreset.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.enablePan = true;
    controls.minDistance = 2.1;
    controls.maxDistance = 10.5;
    // Allow full 360-degree inspection of front grille, curved aluminum coil & rear while preventing floor clip
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    const onControlStart = () => {
      cameraGoalRef.current = null;
      if (idleActiveRef.current || cinemaActiveRef.current) {
        idleActiveRef.current = false;
        cinemaActiveRef.current = false;
        camera.up.set(0, 1, 0);
        if (Math.abs(camera.fov - 33.5) > 0.05) {
          camera.fov = 33.5;
          camera.updateProjectionMatrix();
        }
        if (lastReportedShotRef.current !== null) {
          lastReportedShotRef.current = null;
          onCinemaShotChangeRef.current?.(null);
        }
        onUserOrbitStartRef.current?.();
      }
    };
    controls.addEventListener('start', onControlStart);

    // --- Sculpted Dark-Studio Commercial Rim, Dual Softbox Strips & Crisp Self-Shadowing Key Rig ---
    const hemiLight = new THREE.HemisphereLight(0x849ec2, 0x050609, 0.12);
    scene.add(hemiLight);

    // Elevated 3/4 overhead-right key light casts crisp directional self-shadows across louvers, recessed inham, badge & floor
    const keyLight = new THREE.DirectionalLight(0xf3f7ff, 2.55);
    keyLight.position.set(2.7, 5.1, 2.15);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.radius = 2.0;
    keyLight.shadow.camera.near = 2.2;
    keyLight.shadow.camera.far = 11.5;
    keyLight.shadow.camera.left = -2.1;
    keyLight.shadow.camera.right = 2.1;
    keyLight.shadow.camera.top = 2.3;
    keyLight.shadow.camera.bottom = -1.7;
    keyLight.shadow.bias = -0.00012;
    keyLight.shadow.normalBias = 0.009;
    scene.add(keyLight);

    // Left-rear architectural rim carving the curved silver aluminum evaporator coil & left metallic edge
    const rimLight = new THREE.DirectionalLight(0xc8dfff, 2.85);
    rimLight.position.set(-5.4, 2.4, -2.2);
    scene.add(rimLight);

    // Right-rear metallic kicker sweeping highlights along the right steel panel
    const rightKickerLight = new THREE.DirectionalLight(0xe2eeff, 2.25);
    rightKickerLight.position.set(5.0, 2.3, -1.8);
    scene.add(rightKickerLight);

    // Frontal fill kept strictly at 0 for black finishes so shadows stay deep and sculptural
    const frontFillLight = new THREE.DirectionalLight(0xeef3fc, 0.0);
    frontFillLight.position.set(-1.6, 1.8, 4.8);
    scene.add(frontFillLight);

    // Dual Studio Softboxes (overhead linear softbox + right-front vertical strip) for authentic metallic sheen
    let softboxLight: THREE.RectAreaLight | null = null;
    let sideStripLight: THREE.RectAreaLight | null = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      softboxLight = new THREE.RectAreaLight(0xf2f6ff, 2.15, 5.4, 1.15);
      softboxLight.position.set(0.25, 4.2, 0.35);
      softboxLight.lookAt(0, HP_DIMS.cabinetCenterY, 0.0);
      scene.add(softboxLight);

      sideStripLight = new THREE.RectAreaLight(0xe2eeff, 1.75, 1.05, 3.6);
      sideStripLight.position.set(3.85, 1.95, 1.85);
      sideStripLight.lookAt(0.2, HP_DIMS.cabinetCenterY, 0.1);
      scene.add(sideStripLight);
    }

    // --- Procedural Textures & Seamless Dark Architectural Slate Floor ---
    maxAnisoRef.current = Math.min(renderer.capabilities.getMaxAnisotropy(), 16);
    const textures = createProceduralTextures(renderer);
    const stageGeos: THREE.BufferGeometry[] = [];
    const stageMats: THREE.Material[] = [];

    const floorGeo = new THREE.CircleGeometry(28, 64);
    floorGeo.rotateX(-Math.PI / 2);
    stageGeos.push(floorGeo);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.studioFloorColorMap,
      roughnessMap: textures.studioFloorRoughnessMap,
      roughness: 0.78,
      metalness: 0.06,
      envMapIntensity: 0.22,
    });
    stageMats.push(floorMat);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = 0;
    floorMesh.receiveShadow = false;
    scene.add(floorMesh);

    // Single physically accurate ShadowMaterial plane receiving ONLY the real 3D cast shadow (zero fake oval blobs!)
    const shadowCatcherGeo = new THREE.CircleGeometry(10, 48);
    shadowCatcherGeo.rotateX(-Math.PI / 2);
    stageGeos.push(shadowCatcherGeo);
    const shadowCatcherMat = new THREE.ShadowMaterial({
      color: 0x000000,
      opacity: studioLightRef.current.shadowStrength * 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    stageMats.push(shadowCatcherMat);
    const shadowCatcherMesh = new THREE.Mesh(shadowCatcherGeo, shadowCatcherMat);
    shadowCatcherMesh.position.y = 0.002;
    shadowCatcherMesh.receiveShadow = true;
    shadowCatcherMesh.renderOrder = 1;
    scene.add(shadowCatcherMesh);

    // --- Hero Assembly: Daikin Altherma 4 Outdoor Unit + Swirling Orange Fan Airflow ---
    const heroAnchor = new THREE.Group();
    heroAnchor.position.set(0, 0, 0);
    scene.add(heroAnchor);

    const hpModel = buildDaikinAltherma4Model(textures);
    hpModel.setFinishColor(cabinetColorRef.current);
    hpModel.setLogoTransform(logoTransformRef.current);
    hpModel.setSideStickerTransform(sideStickerTransformRef.current);
    modelRef.current = hpModel;
    heroAnchor.add(hpModel.root);

    const windSystem = createFanOrangeWindSystem();
    heroAnchor.add(windSystem.group);

    // Optional deterministic starting timestamp for QA (?cinemaTime=seconds)
    const params = new URLSearchParams(window.location.search);
    const urlCinemaTime = Number(params.get('cinemaTime'));
    const initialCinemaClock =
      params.has('cinemaTime') && Number.isFinite(urlCinemaTime) && urlCinemaTime >= 0
        ? urlCinemaTime
        : 0;

    if (cameraPresetRef.current === 'cinema') {
      cinemaClockRef.current = initialCinemaClock;
      const cinemaPose = computeCinematicSequenceFrame(initialCinemaClock);
      camera.fov = cinemaPose.fov;
      camera.updateProjectionMatrix();
      camera.up.set(Math.sin(cinemaPose.rollRad), Math.cos(cinemaPose.rollRad), 0);
      camera.position.set(cinemaPose.position.x, cinemaPose.position.y, cinemaPose.position.z);
      controls.target.set(cinemaPose.target.x, cinemaPose.target.y, cinemaPose.target.z);
      controls.update();
    } else if (cameraPresetRef.current === 'idle') {
      const startClock = reducedMotion ? 2.0 : 1.2;
      idleClockRef.current = startClock;
      const idlePose = computeIdleShowcaseCamera(startClock);
      camera.position.set(idlePose.position.x, idlePose.position.y, idlePose.position.z);
      controls.target.set(idlePose.target.x, idlePose.target.y, idlePose.target.z);
      controls.update();
    }

    const studioRig: StudioRigHandles = {
      renderer,
      isSoftwareGl,
      hemiLight,
      keyLight,
      rimLight,
      rightKickerLight,
      frontFillLight,
      softboxLight,
      sideStripLight,
      shadowCatcherMat,
      shadowCatcherMesh,
      setWarmLightScale: windSystem.setWarmLightScale,
    };
    studioRigRef.current = studioRig;
    applyStudioLightingToRig(studioRig, cabinetColorRef.current, studioLightRef.current);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // --- Simulation & Animation Loop (starts at 0 so fan & orange airflow visibly accelerate to selected speed!) ---
    let simState = createInitialHeatPumpSimState(0.0);
    let lastTimeMs = performance.now();
    let lastReportedRpm = -1;
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;

      const nowMs = performance.now();
      const rawDt = Math.min((nowMs - lastTimeMs) / 1000, isSoftwareGl ? 0.16 : 0.08);
      lastTimeMs = nowMs;
      const dt = reducedMotion ? Math.min(rawDt, 0.016) * 0.25 : rawDt;
      const safeRawDt = Math.max(rawDt, 0.016);

      if (cinemaActiveRef.current) {
        if (!reducedMotion) {
          cinemaClockRef.current += safeRawDt;
        }
        const cinemaFrame = computeCinematicSequenceFrame(cinemaClockRef.current);
        const alpha = 1 - Math.exp(-3.2 * safeRawDt);
        camera.position.x += (cinemaFrame.position.x - camera.position.x) * alpha;
        camera.position.y += (cinemaFrame.position.y - camera.position.y) * alpha;
        camera.position.z += (cinemaFrame.position.z - camera.position.z) * alpha;
        controls.target.x += (cinemaFrame.target.x - controls.target.x) * alpha;
        controls.target.y += (cinemaFrame.target.y - controls.target.y) * alpha;
        controls.target.z += (cinemaFrame.target.z - controls.target.z) * alpha;
        if (Math.abs(camera.fov - cinemaFrame.fov) > 0.02) {
          camera.fov += (cinemaFrame.fov - camera.fov) * alpha;
          camera.updateProjectionMatrix();
        }
        camera.up.x += (Math.sin(cinemaFrame.rollRad) - camera.up.x) * alpha;
        camera.up.y += (Math.cos(cinemaFrame.rollRad) - camera.up.y) * alpha;
        camera.up.normalize();

        if (lastReportedShotRef.current !== cinemaFrame.shotId) {
          lastReportedShotRef.current = cinemaFrame.shotId;
          onCinemaShotChangeRef.current?.(cinemaFrame.shotId);
        }
      } else {
        if (Math.abs(camera.up.x) > 0.0005 || Math.abs(camera.up.y - 1) > 0.0005) {
          const resetAlpha = 1 - Math.exp(-6.0 * safeRawDt);
          camera.up.x += (0 - camera.up.x) * resetAlpha;
          camera.up.y += (1 - camera.up.y) * resetAlpha;
          camera.up.normalize();
        }
        if (Math.abs(camera.fov - 33.5) > 0.05) {
          camera.fov += (33.5 - camera.fov) * (1 - Math.exp(-6.0 * safeRawDt));
          camera.updateProjectionMatrix();
        }

        if (idleActiveRef.current) {
          if (!reducedMotion) {
            idleClockRef.current += safeRawDt;
          }
          const idlePose = computeIdleShowcaseCamera(idleClockRef.current);
          const alpha = 1 - Math.exp(-3.6 * safeRawDt);
          camera.position.x += (idlePose.position.x - camera.position.x) * alpha;
          camera.position.y += (idlePose.position.y - camera.position.y) * alpha;
          camera.position.z += (idlePose.position.z - camera.position.z) * alpha;
          controls.target.x += (idlePose.target.x - controls.target.x) * alpha;
          controls.target.y += (idlePose.target.y - controls.target.y) * alpha;
          controls.target.z += (idlePose.target.z - controls.target.z) * alpha;
        } else {
          const goal = cameraGoalRef.current;
          if (goal) {
            const alpha = 1 - Math.exp(-5.4 * safeRawDt);
            camera.position.lerp(goal.position, alpha);
            controls.target.lerp(goal.target, alpha);
            if (
              camera.position.distanceToSquared(goal.position) < 0.0004 &&
              controls.target.distanceToSquared(goal.target) < 0.0004
            ) {
              camera.position.copy(goal.position);
              controls.target.copy(goal.target);
              cameraGoalRef.current = null;
            }
          }
        }
      }

      // Advance pure heat-pump fan kinematics & swirling orange airflow
      simState = stepHeatPumpSimulation(simState, controlTargetRef.current, Math.max(dt, 0.016));
      hpModel.applyState(simState.fanAngleRad, simState.spinFactor, simState.windStrength);
      windSystem.update(
        simState.spinFactor,
        simState.windStrength,
        simState.elapsed,
        Math.max(dt, 0.016),
      );

      controls.update();
      renderer.render(scene, camera);

      const roundedRpm = Math.round(simState.rpm / 10) * 10;
      if (roundedRpm !== lastReportedRpm) {
        lastReportedRpm = roundedRpm;
        onLiveRpmChangeRef.current?.(roundedRpm);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      modelRef.current = null;
      studioRigRef.current = null;
      hpModel.dispose();
      windSystem.dispose();
      textures.dispose();
      envTarget.dispose();
      for (const g of stageGeos) g.dispose();
      for (const m of stageMats) m.dispose();
      if (softboxLight) scene.remove(softboxLight);
      if (sideStripLight) scene.remove(sideStripLight);

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#05070B] px-6 text-center text-[#F3F5F9]">
        <img
          src="/assets/aistudio/cq5dam.web.1280.1280__1__1d42ab77.jpeg"
          alt="Daikin Altherma 4 warmtepomp buitenunit"
          className="mb-6 max-h-60 w-auto rounded-lg object-contain"
        />
        <p className="text-base font-semibold">WebGL 3D-weergave niet beschikbaar</p>
        <p className="mt-1 max-w-md text-sm text-[#9CA4B3]">
          Schakel hardwareversnelling in of herlaad de pagina om het interactieve 3D-model van de Daikin Altherma 4 te bekijken.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-testid="heatpump-3d-viewport"
      className="h-full w-full cursor-grab active:cursor-grabbing"
      aria-label="Interactief 3D-model van de Daikin Altherma 4 warmtepomp buitenunit"
    />
  );
}
