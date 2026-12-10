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
  stepHeatPumpSimulation,
  StudioLightSettings,
} from '../simulation/heatPumpKinematics';
import { createFanOrangeWindSystem } from './fanWindSystem';
import { buildDaikinAltherma4Model, HeatPumpModelHandle } from './heatPumpModel';
import { createCustomLogoTexture } from './logoTexture';
import { createProceduralTextures } from './textures';

export interface HeatPumpViewportProps {
  controlTarget: HeatPumpControlTarget;
  cameraPreset: CameraPreset;
  cameraPresetSeq: number;
  cabinetColor: string;
  studioLight: StudioLightSettings;
  logoFile: File | null;
  logoTransform: LogoTransform;
  onLiveRpmChange?: (rpm: number) => void;
  onLogoStatusChange?: (status: 'default' | 'loaded' | 'error') => void;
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
  onLiveRpmChange,
  onLogoStatusChange,
  onCinemaShotChange,
  onUserOrbitStart,
}: HeatPumpViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlTargetRef = useRef<HeatPumpControlTarget>(controlTarget);
  const onLiveRpmChangeRef = useRef(onLiveRpmChange);
  const onLogoStatusChangeRef = useRef(onLogoStatusChange);
  const onCinemaShotChangeRef = useRef(onCinemaShotChange);
  const onUserOrbitStartRef = useRef(onUserOrbitStart);
  const cabinetColorRef = useRef<string>(cabinetColor);
  const studioLightRef = useRef<StudioLightSettings>(studioLight);
  const logoTransformRef = useRef<LogoTransform>(logoTransform);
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
  onCinemaShotChangeRef.current = onCinemaShotChange;
  onUserOrbitStartRef.current = onUserOrbitStart;
  cabinetColorRef.current = cabinetColor;
  studioLightRef.current = studioLight;
  logoTransformRef.current = logoTransform;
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

    // Mandatory procedural studio environment map on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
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

    // --- Sculpted Dark-Studio Commercial Rim & Overhead-Grazing Rig (ZERO flat frontal wash!) ---
    const hemiLight = new THREE.HemisphereLight(0x7c92b4, 0x08090d, 0.11);
    scene.add(hemiLight);

    // Overhead grazing key light (strictly above unit, NOT behind camera) carves top bevels & casts soft real shadow under feet
    const keyLight = new THREE.DirectionalLight(0xeef3ff, 1.85);
    keyLight.position.set(1.8, 6.4, 0.35);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.radius = 4.5;
    keyLight.shadow.camera.near = 2.0;
    keyLight.shadow.camera.far = 12.5;
    keyLight.shadow.camera.left = -2.6;
    keyLight.shadow.camera.right = 2.6;
    keyLight.shadow.camera.top = 2.6;
    keyLight.shadow.camera.bottom = -2.2;
    keyLight.shadow.bias = -0.00025;
    keyLight.shadow.normalBias = 0.022;
    scene.add(keyLight);

    // Left-rear architectural rim carving the curved silver aluminum evaporator coil & left edge
    const rimLight = new THREE.DirectionalLight(0xc4dbff, 2.45);
    rimLight.position.set(-5.4, 2.4, -2.2);
    scene.add(rimLight);

    // Right-rear edge kicker separating the matte-black right side panel off the obsidian background
    const rightKickerLight = new THREE.DirectionalLight(0xdce9ff, 1.75);
    rightKickerLight.position.set(5.0, 2.2, -2.0);
    scene.add(rightKickerLight);

    // Frontal fill kept strictly at 0 for black finishes so the front never washes out into grey
    const frontFillLight = new THREE.DirectionalLight(0xeef3fc, 0.0);
    frontFillLight.position.set(-1.6, 1.8, 4.8);
    scene.add(frontFillLight);

    // Overhead studio softbox pointing straight down (creates authentic top bevel sheen without front glare)
    let softboxLight: THREE.RectAreaLight | null = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      softboxLight = new THREE.RectAreaLight(0xeef4ff, 0.9, 5.2, 1.1);
      softboxLight.position.set(0.0, 4.3, -0.15);
      softboxLight.lookAt(0, HP_DIMS.cabinetCenterY, -0.15);
      scene.add(softboxLight);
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
      color: 0x0a0d13,
      roughness: 0.72,
      metalness: 0.05,
      envMapIntensity: 0.14,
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
    shadowCatcherMesh.position.y = 0.001;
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
