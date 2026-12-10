import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CABINET_COLOR_PRESETS,
  CINEMA_LOOP_DURATION_SEC,
  computeBadgeDimensions,
  computeCabinetFinishPalette,
  computeCinematicSequenceFrame,
  computeColorLuminance,
  computeFanAngularVelocity,
  computeFanWindCurvePoints,
  computeGrilleBadgePlacement,
  computeIdleShowcaseCamera,
  computeSideStickerPlacement,
  computeStudioLightingForCabinet,
  createInitialHeatPumpSimState,
  DEFAULT_LOGO_TRANSFORM,
  DEFAULT_SIDE_STICKER_TRANSFORM,
  HP_DIMS,
  stepHeatPumpSimulation,
} from './heatPumpKinematics';

test('fan spins up smoothly with inverter inertia and coasts down gently to zero when turned off', () => {
  let state = createInitialHeatPumpSimState(0);
  const runTarget = {
    isRunning: true,
    fanSpeed: 'turbo' as const,
    airflowLevel: 'normaal' as const,
  };

  for (let i = 0; i < 180; i++) {
    state = stepHeatPumpSimulation(state, runTarget, 1 / 60);
  }
  assert.ok(state.spinFactor > 0.98, `expected fan spinFactor > 0.98, got ${state.spinFactor}`);
  assert.ok(state.windStrength > 1.4, `expected turbo windStrength > 1.4, got ${state.windStrength}`);
  assert.ok(state.rpm > 850, `expected turbo RPM > 850, got ${state.rpm}`);

  const stopTarget = {
    isRunning: false,
    fanSpeed: 'turbo' as const,
    airflowLevel: 'normaal' as const,
  };
  for (let i = 0; i < 360; i++) {
    state = stepHeatPumpSimulation(state, stopTarget, 1 / 60);
  }
  assert.ok(state.spinFactor < 0.01, `expected stopped spinFactor < 0.01, got ${state.spinFactor}`);
  assert.ok(state.windStrength < 0.02, `expected stopped windStrength < 0.02, got ${state.windStrength}`);
  assert.equal(computeFanAngularVelocity(0, 'turbo'), 0);
});

test('fan airflow curves project strictly forward out of the circular fan aperture in +Z', () => {
  for (let s = 0; s < 10; s++) {
    const pts = computeFanWindCurvePoints(s, 10, 1.0, 1.0, 2.4);
    assert.equal(pts.length, 10);
    for (let i = 1; i < pts.length; i++) {
      assert.ok(
        pts[i].z > pts[i - 1].z,
        `stream ${s} point ${i} must advance strictly in +Z (${pts[i].z} <= ${pts[i - 1].z})`,
      );
    }
    const startRadialDist = Math.hypot(
      pts[0].x - HP_DIMS.fanCenterX,
      pts[0].y - HP_DIMS.fanCenterY,
    );
    assert.ok(
      startRadialDist > HP_DIMS.fanHubRadius && startRadialDist < HP_DIMS.fanRadius,
      `stream ${s} must originate inside fan blade annulus, got r=${startRadialDist.toFixed(3)}`,
    );
    assert.ok(
      pts[pts.length - 1].z > HP_DIMS.frontGrilleZ + 1.4,
      'orange fan airflow must project visibly forward out of the front grille',
    );
  }
});

test('default Altherma 4 finish pairs metallic gunmetal-iron outer frame with deep black front grille', () => {
  const def = computeCabinetFinishPalette(CABINET_COLOR_PRESETS[0].hex);
  const silver = computeCabinetFinishPalette('#8b93a0');

  assert.equal(def.isLight, false);
  const casingLum = computeColorLuminance(def.casingHex);
  assert.ok(casingLum > 0.2 && casingLum < 0.38, `default outer frame must be metallic gunmetal-iron grey, got lum=${casingLum.toFixed(3)}`);
  assert.ok(def.metalness >= 0.7, 'outer frame uses authentic metallic iron/steel reflectance');
  assert.ok(def.envMapIntensity >= 1.1, 'outer frame reflects high-contrast dark studio strips');
  assert.ok(def.clearcoat > 0.2, 'outer frame catches subtle specular bevel glints');
  assert.ok(computeColorLuminance(def.grilleHex) < 0.05, 'front horizontal louver grille stays strictly deep black');

  const defaultRig = computeStudioLightingForCabinet(CABINET_COLOR_PRESETS[0].hex);
  const lightRig = computeStudioLightingForCabinet(silver.casingHex);
  assert.equal(defaultRig.frontFillIntensity, 0, 'default iron/black finish must have zero frontal camera-side fill light');
  assert.ok(defaultRig.keyPos[1] >= 4.5 && defaultRig.keyPos[2] <= 2.5, 'key light sits at elevated 3/4 overhead-right studio angle for crisp self-shadows');
  assert.ok(defaultRig.hemiIntensity <= 0.18, 'controlled ambient preserves deep front grille contrast');
  assert.ok(lightRig.keyIntensity < defaultRig.keyIntensity);
});

test('custom grille logo placement stays safely within front louver frame and scales cleanly', () => {
  const wideBounds = computeBadgeDimensions(1200, 300);
  const defPos = computeGrilleBadgePlacement(wideBounds, DEFAULT_LOGO_TRANSFORM);
  assert.ok(Math.abs(defPos.x) < 0.1, 'default Daikin badge sits near horizontal center');
  assert.ok(defPos.y > HP_DIMS.cabinetBottomY + HP_DIMS.height * 0.8, 'default Daikin badge sits near top of grille');

  const scaled = computeGrilleBadgePlacement(wideBounds, { xPct: 50, yPct: 50, scale: 1.8 });
  assert.ok(scaled.width > defPos.width * 1.5, 'scale multiplier enlarges logo badge');
  assert.ok(scaled.x + scaled.width / 2 < HP_DIMS.width / 2, 'badge never clips outside cabinet right edge');

  const stickerBounds = computeBadgeDimensions(800, 600, 0.54, 0.52);
  const stickerDefault = computeSideStickerPlacement(stickerBounds, DEFAULT_SIDE_STICKER_TRANSFORM);
  assert.ok(
    Math.abs(stickerDefault.z - -0.055) < 0.03,
    `default right-side sticker should be centered on right panel, got z=${stickerDefault.z.toFixed(3)}`,
  );
  assert.ok(
    stickerDefault.y - stickerDefault.height / 2 > 0.69,
    'right-side sticker stays strictly above lower-right service cover plate (top ~0.684)',
  );
  const stickerLowest = computeSideStickerPlacement(stickerBounds, {
    ...DEFAULT_SIDE_STICKER_TRANSFORM,
    yPct: 0,
  });
  assert.ok(
    stickerLowest.y < 1.0 && stickerLowest.y - stickerLowest.height / 2 > 0.69,
    `lowest right-side sticker should reach well down into lower half above cover plate, got y=${stickerLowest.y.toFixed(3)}`,
  );
  assert.ok(
    stickerDefault.z + stickerDefault.width / 2 < HP_DIMS.depth / 2 - 0.16,
    'right-side sticker stays strictly behind front-right vertical seam',
  );
  assert.ok(
    stickerDefault.z - stickerDefault.width / 2 > -HP_DIMS.depth / 2 + 0.05,
    'right-side sticker stays strictly ahead of rear-right seam',
  );
  const stickerLarge = computeSideStickerPlacement(stickerBounds, {
    ...DEFAULT_SIDE_STICKER_TRANSFORM,
    scale: 1.85,
  });
  const origAspect = stickerBounds.width / stickerBounds.height;
  const largeAspect = stickerLarge.width / stickerLarge.height;
  assert.ok(
    Math.abs(origAspect - largeAspect) < 0.01,
    `scaled right-side sticker must preserve aspect ratio (${origAspect.toFixed(3)} vs ${largeAspect.toFixed(3)})`,
  );
});

test('cinematic loop and idle showcase orbit smoothly including right-side sticker pass', () => {
  let prev = computeCinematicSequenceFrame(0);
  let sawRightStickerShot = false;
  for (let t = 0.25; t <= CINEMA_LOOP_DURATION_SEC; t += 0.25) {
    const f = computeCinematicSequenceFrame(t);
    assert.ok(f.position.z >= 0.85, `camera stays safely clear of rear plane at t=${t}`);
    assert.equal(f.cutFadeBlack, 0);
    if (f.shotId === 'right-sticker' && f.position.x > 4.0 && f.position.z < 1.6) {
      sawRightStickerShot = true;
    }
    const step = Math.hypot(
      f.position.x - prev.position.x,
      f.position.y - prev.position.y,
      f.position.z - prev.position.z,
    );
    assert.ok(step < 0.35, `camera must glide smoothly at t=${t}, got step=${step.toFixed(3)}`);
    prev = f;
  }
  assert.ok(sawRightStickerShot, 'Cinema reel must clearly showcase the right-side panel & sticker');

  const startF = computeCinematicSequenceFrame(0);
  const endF = computeCinematicSequenceFrame(CINEMA_LOOP_DURATION_SEC - 0.01);
  const wrapGap = Math.hypot(
    startF.position.x - endF.position.x,
    startF.position.y - endF.position.y,
    startF.position.z - endF.position.z,
  );
  assert.ok(wrapGap < 0.06, `Cinema loop must wrap seamlessly, got gap=${wrapGap.toFixed(4)}`);

  const idleLeft = computeIdleShowcaseCamera(0);
  const idleRight = computeIdleShowcaseCamera(Math.PI / 0.32);
  assert.ok(idleRight.position.x > idleLeft.position.x + 2.5);
});
