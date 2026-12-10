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
  computeStudioLightingForCabinet,
  createInitialHeatPumpSimState,
  DEFAULT_LOGO_TRANSFORM,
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

test('default Altherma 4 finish stays true deep matte black with grazing studio lighting (zero front wash)', () => {
  const def = computeCabinetFinishPalette(CABINET_COLOR_PRESETS[0].hex);
  const silver = computeCabinetFinishPalette('#888f9b');

  assert.equal(def.isLight, false);
  assert.ok(computeColorLuminance(def.casingHex) < 0.07, 'default cabinet casing must be truly deep black');
  assert.ok(computeColorLuminance(def.frameLipHex) < 0.07, 'default front bezel frame must be truly deep black');
  assert.ok(def.envMapIntensity <= 0.15, 'matte black casing keeps ultra-low envMapIntensity so reflections never wash it grey');
  assert.equal(def.clearcoat, 0, 'matte black avoids clearcoat glare');
  assert.equal(def.grilleHex, '#050608', 'front horizontal louver grille stays pitch matte black');

  const darkRig = computeStudioLightingForCabinet(CABINET_COLOR_PRESETS[0].hex);
  const lightRig = computeStudioLightingForCabinet(silver.casingHex);
  assert.equal(darkRig.frontFillIntensity, 0, 'black finish must have zero frontal camera-side fill light');
  assert.ok(darkRig.keyPos[2] <= 0.5, 'key light must graze overhead/side rather than flooding straight from front');
  assert.ok(darkRig.hemiIntensity <= 0.15, 'low ambient preserves rich velvet blacks');
  assert.ok(lightRig.keyIntensity < darkRig.keyIntensity);
});

test('custom grille logo placement stays safely within front louver frame and scales cleanly', () => {
  const wideBounds = computeBadgeDimensions(1200, 300);
  const defPos = computeGrilleBadgePlacement(wideBounds, DEFAULT_LOGO_TRANSFORM);
  assert.ok(Math.abs(defPos.x) < 0.1, 'default Daikin badge sits near horizontal center');
  assert.ok(defPos.y > HP_DIMS.cabinetBottomY + HP_DIMS.height * 0.8, 'default Daikin badge sits near top of grille');

  const scaled = computeGrilleBadgePlacement(wideBounds, { xPct: 50, yPct: 50, scale: 1.8 });
  assert.ok(scaled.width > defPos.width * 1.5, 'scale multiplier enlarges logo badge');
  assert.ok(scaled.x + scaled.width / 2 < HP_DIMS.width / 2, 'badge never clips outside cabinet right edge');
});

test('cinematic loop and idle showcase orbit smoothly with seamless 36s wrap', () => {
  let prev = computeCinematicSequenceFrame(0);
  for (let t = 0.25; t <= CINEMA_LOOP_DURATION_SEC; t += 0.25) {
    const f = computeCinematicSequenceFrame(t);
    assert.ok(f.position.z >= 2.5, `camera stays well in front of unit at t=${t}`);
    assert.equal(f.cutFadeBlack, 0);
    const step = Math.hypot(
      f.position.x - prev.position.x,
      f.position.y - prev.position.y,
      f.position.z - prev.position.z,
    );
    assert.ok(step < 0.35, `camera must glide smoothly at t=${t}, got step=${step.toFixed(3)}`);
    prev = f;
  }

  const startF = computeCinematicSequenceFrame(0);
  const endF = computeCinematicSequenceFrame(CINEMA_LOOP_DURATION_SEC - 0.01);
  const wrapGap = Math.hypot(
    startF.position.x - endF.position.x,
    startF.position.y - endF.position.y,
    startF.position.z - endF.position.z,
  );
  assert.ok(wrapGap < 0.06, `36s loop must wrap seamlessly, got gap=${wrapGap.toFixed(4)}`);

  const idleLeft = computeIdleShowcaseCamera(0);
  const idleRight = computeIdleShowcaseCamera(Math.PI / 0.32);
  assert.ok(idleRight.position.x > idleLeft.position.x + 2.5);
});
