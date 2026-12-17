import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_CAMERA_Z,
  BASE_FOV_DEG,
  clamp,
  clamp01,
  computeCameraPose,
  computeFrustumPlaneScale,
  createLookAtMatrix,
  createPerspectiveMatrix,
  createRadialDomeDepth,
  damp,
  dilateDepthField,
  generatePlaneGrid,
  mapGyroToPointer,
  multiplyMat4,
  regularizeDepthField,
  resolveAspectRatio,
  smoothDepthField,
  smoothstep,
} from '../src/math.js';

test('clamp and smoothstep handle boundaries safely', () => {
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(15, 0, 10), 10);
  assert.equal(clamp01(0.42), 0.42);
  assert.equal(smoothstep(0, 1, -1), 0);
  assert.equal(smoothstep(0, 1, 0.5), 0.5);
  assert.equal(smoothstep(0, 1, 2), 1);
  assert.equal(smoothstep(0.5, 0.5, 0.5), 1);
});

test('damp is frame-rate independent across split vs single steps', () => {
  const singleStep = damp(0, 1, 10, 0.1);
  const halfStep1 = damp(0, 1, 10, 0.05);
  const halfStep2 = damp(halfStep1, 1, 10, 0.05);
  assert.ok(Math.abs(singleStep - halfStep2) < 1e-12);
  assert.equal(damp(0.3, 0.9, 10, 0), 0.3);
});

test('resolveAspectRatio parses ratios, floats, and image dimensions', () => {
  assert.ok(Math.abs(resolveAspectRatio('4:5') - 0.8) < 1e-6);
  assert.ok(Math.abs(resolveAspectRatio('16:10') - 1.6) < 1e-6);
  assert.ok(Math.abs(resolveAspectRatio('1.25') - 1.25) < 1e-6);
  assert.ok(Math.abs(resolveAspectRatio('auto', 1200, 800) - 1.5) < 1e-6);
  assert.equal(resolveAspectRatio('auto', 0, 0), 0.8);
});

test('perspective, lookAt, and multiplyMat4 produce valid finite transforms', () => {
  const proj = createPerspectiveMatrix(BASE_FOV_DEG, 0.8, 0.1, 10);
  const view = createLookAtMatrix(0, 0, BASE_CAMERA_Z, 0, 0, 0);
  const vp = multiplyMat4(proj, view);
  assert.equal(vp.length, 16);
  for (const v of vp) assert.ok(Number.isFinite(v));

  // Center point (0, 0, 0, 1) should project to x=0, y=0 in clip space
  const clipX = vp[12];
  const clipY = vp[13];
  const clipW = vp[15];
  assert.ok(Math.abs(clipX / clipW) < 1e-6);
  assert.ok(Math.abs(clipY / clipW) < 1e-6);
});

test('computeFrustumPlaneScale matches camera FOV and aspect', () => {
  const scale = computeFrustumPlaneScale(34, 1.72, 1.6);
  assert.ok(scale.height > 1 && scale.height < 1.2);
  assert.ok(Math.abs(scale.width / scale.height - 1.6) < 1e-6);
});

test('computeCameraPose handles orbit, dolly, swing, and still modes', () => {
  const orbit = computeCameraPose('orbit', Math.PI * 0.5, 1, -1, 0.8);
  const dolly = computeCameraPose('dolly', Math.PI * 0.5, 0, 0, 1.0);
  const swing = computeCameraPose('swing', Math.PI * 0.5, 0, 0, 0.5);
  const still = computeCameraPose('still', Math.PI * 0.5, 0.5, -0.5, 0.65);

  assert.ok(orbit.camX > 0.15);
  assert.ok(dolly.camZ < BASE_CAMERA_Z);
  assert.ok(dolly.fov > BASE_FOV_DEG);
  assert.ok(swing.camX > 0);
  assert.equal(still.camZ, BASE_CAMERA_Z);
  assert.equal(still.fov, BASE_FOV_DEG);
});

test('mapGyroToPointer calibrates against baseline and clamps extremes', () => {
  const base = { beta: 45, gamma: 0 };
  const center = mapGyroToPointer(45, 0, base, 26);
  assert.equal(center.x, 0);
  assert.equal(center.y, -0);

  const tilted = mapGyroToPointer(58, -13, base, 26);
  assert.ok(Math.abs(tilted.x - -0.5) < 1e-6);
  assert.ok(Math.abs(tilted.y - -0.5) < 1e-6);

  const extreme = mapGyroToPointer(150, 150, base, 26);
  assert.equal(extreme.x, 1);
  assert.equal(extreme.y, -1);
});

test('generatePlaneGrid emits valid Uint16 triangle indices and normalized coordinates', () => {
  const grid = generatePlaneGrid(16, 12);
  assert.equal(grid.positions.length, 17 * 13 * 2);
  assert.equal(grid.indices.length, 16 * 12 * 6);
  assert.equal(grid.positions[0], -0.5);
  assert.equal(grid.positions[1], -0.5);
  assert.equal(grid.positions[grid.positions.length - 2], 0.5);
  assert.equal(grid.positions[grid.positions.length - 1], 0.5);

  const maxIndex = 17 * 13 - 1;
  for (const idx of grid.indices) {
    assert.ok(idx >= 0 && idx <= maxIndex);
  }
});

test('depth field helpers create smooth dome and regularize noisy inputs', () => {
  const dome = createRadialDomeDepth(32, 32);
  const centerVal = dome.values[14 * 32 + 16];
  const cornerVal = dome.values[0];
  assert.ok(centerVal > cornerVal);

  const raw = new Float32Array(32 * 32);
  for (let y = 10; y < 22; y++) {
    for (let x = 10; x < 22; x++) {
      raw[y * 32 + x] = 1.0;
    }
  }
  const dilated = dilateDepthField(Float32Array.from(raw), 32, 32, 1);
  assert.equal(dilated[9 * 32 + 9], 1.0);

  const smoothed = smoothDepthField(Float32Array.from(raw), 32, 32, 2);
  assert.ok(smoothed[9 * 32 + 16] > 0 && smoothed[9 * 32 + 16] < 1);

  const reg = regularizeDepthField(raw, 32, 32);
  assert.equal(reg.values.length, 32 * 32);
  assert.ok(reg.values[16 * 32 + 16] > reg.values[0]);
});
