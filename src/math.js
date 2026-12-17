export const BASE_FOV_DEG = 34;
export const BASE_CAMERA_Z = 1.72;
export const VALID_MOTIONS = ['orbit', 'dolly', 'swing', 'still'];

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function clamp01(value) {
  return clamp(value, 0, 1);
}

export function smoothstep(edge0, edge1, x) {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-8) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / span);
  return t * t * (3 - 2 * t);
}

/**
 * Frame-rate independent exponential smoothing toward target.
 */
export function damp(current, target, lambda, dt) {
  if (dt <= 0) return current;
  const alpha = 1 - Math.exp(-Math.max(0, lambda) * dt);
  return current + (target - current) * alpha;
}

/**
 * Parse aspect strings like "4:5", "16:10", "1.5", or "auto".
 */
export function resolveAspectRatio(aspectAttr, imgWidth = 0, imgHeight = 0) {
  if (aspectAttr && aspectAttr !== 'auto' && aspectAttr !== 'original') {
    if (aspectAttr.includes(':')) {
      const [wStr, hStr] = aspectAttr.split(':');
      const w = Number(wStr);
      const h = Number(hStr);
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        return clamp(w / h, 0.25, 4);
      }
    }
    const numeric = Number(aspectAttr);
    if (Number.isFinite(numeric) && numeric > 0) {
      return clamp(numeric, 0.25, 4);
    }
  }
  if (imgWidth > 0 && imgHeight > 0) {
    return clamp(imgWidth / imgHeight, 0.25, 4);
  }
  return 0.8;
}

/**
 * Build a column-major perspective projection matrix.
 */
export function createPerspectiveMatrix(fovDeg, aspect, near, far) {
  const f = 1 / Math.tan(((fovDeg * Math.PI) / 180) * 0.5);
  const nf = 1 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / Math.max(0.05, aspect);
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

/**
 * Build a column-major lookAt view matrix.
 */
export function createLookAtMatrix(eyeX, eyeY, eyeZ, centerX = 0, centerY = 0, centerZ = 0, upX = 0, upY = 1, upZ = 0) {
  let zx = eyeX - centerX;
  let zy = eyeY - centerY;
  let zz = eyeZ - centerZ;
  let len = Math.hypot(zx, zy, zz);
  if (len < 1e-6) {
    zz = 1;
    len = 1;
  }
  zx /= len;
  zy /= len;
  zz /= len;

  let xx = upY * zz - upZ * zy;
  let xy = upZ * zx - upX * zz;
  let xz = upX * zy - upY * zx;
  len = Math.hypot(xx, xy, xz);
  if (len < 1e-6) {
    xx = 1;
    xy = 0;
    xz = 0;
  } else {
    xx /= len;
    xy /= len;
    xz /= len;
  }

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const out = new Float32Array(16);
  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;
  out[4] = xy;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;
  out[12] = -(xx * eyeX + xy * eyeY + xz * eyeZ);
  out[13] = -(yx * eyeX + yy * eyeY + yz * eyeZ);
  out[14] = -(zx * eyeX + zy * eyeY + zz * eyeZ);
  out[15] = 1;
  return out;
}

/**
 * Multiply two column-major 4x4 matrices: a * b.
 */
export function multiplyMat4(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const c = col * 4;
    const b0 = b[c];
    const b1 = b[c + 1];
    const b2 = b[c + 2];
    const b3 = b[c + 3];
    out[c] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[c + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

/**
 * Compute frustum plane dimensions at BASE_CAMERA_Z so the image fills the viewport cleanly.
 */
export function computeFrustumPlaneScale(fovDeg, camZ, viewAspect) {
  const fovRad = (fovDeg * Math.PI) / 180;
  const frustumH = 2 * Math.tan(fovRad * 0.5) * camZ;
  const frustumW = frustumH * Math.max(0.05, viewAspect);
  return { width: frustumW, height: frustumH };
}

/**
 * Compute camera position and FOV for the selected motion preset and damped pointer offsets.
 */
export function computeCameraPose(mode, phase, pointerX, pointerY, strength = 0.65) {
  const ratio = clamp(strength, 0, 1.5);
  const px = clamp(pointerX, -1, 1);
  const py = clamp(pointerY, -1, 1);
  const ampX = 0.115 * (0.25 + 0.75 * ratio);
  const ampY = 0.068 * (0.25 + 0.75 * ratio);
  const sinP = Math.sin(phase);
  const cosP = Math.cos(phase);

  if (mode === 'orbit') {
    return {
      camX: px * 0.145 + sinP * ampX,
      camY: py * 0.1 + cosP * ampY * 0.72,
      camZ: BASE_CAMERA_Z,
      fov: BASE_FOV_DEG,
    };
  }
  if (mode === 'dolly') {
    return {
      camX: px * 0.135 + cosP * ampX * 0.35,
      camY: py * 0.095,
      camZ: BASE_CAMERA_Z - sinP * 0.18 * (0.25 + 0.75 * ratio),
      fov: BASE_FOV_DEG + sinP * 4.2 * (0.25 + 0.75 * ratio),
    };
  }
  if (mode === 'swing') {
    return {
      camX: px * 0.145 + sinP * ampX * 1.2,
      camY: py * 0.08,
      camZ: BASE_CAMERA_Z,
      fov: BASE_FOV_DEG,
    };
  }
  return {
    camX: px * 0.155,
    camY: py * 0.105,
    camZ: BASE_CAMERA_Z,
    fov: BASE_FOV_DEG,
  };
}

/**
 * Map DeviceOrientation (beta, gamma) relative to an initial baseline into [-1, 1] pointer space.
 */
export function mapGyroToPointer(beta, gamma, baseline, maxTiltDeg = 26) {
  const b = Number.isFinite(beta) ? beta : 0;
  const g = Number.isFinite(gamma) ? gamma : 0;
  const baseBeta = baseline?.beta ?? b;
  const baseGamma = baseline?.gamma ?? g;
  const dx = clamp((g - baseGamma) / maxTiltDeg, -1, 1);
  const dy = clamp((b - baseBeta) / maxTiltDeg, -1, 1);
  return { x: dx, y: -dy };
}

/**
 * Generate a displaced-grid vertex position buffer (x, y in [-0.5, 0.5]) and Uint16 index buffer.
 */
export function generatePlaneGrid(cols = 128, rows = 128) {
  const c = clamp(Math.round(cols), 4, 240);
  const r = clamp(Math.round(rows), 4, 240);
  const vertCount = (c + 1) * (r + 1);
  const positions = new Float32Array(vertCount * 2);
  let p = 0;
  for (let row = 0; row <= r; row++) {
    const y = row / r - 0.5;
    for (let col = 0; col <= c; col++) {
      const x = col / c - 0.5;
      positions[p++] = x;
      positions[p++] = y;
    }
  }
  const indices = new Uint16Array(c * r * 6);
  let idx = 0;
  const stride = c + 1;
  for (let row = 0; row < r; row++) {
    for (let col = 0; col < c; col++) {
      const i0 = row * stride + col;
      const i1 = i0 + 1;
      const i2 = i0 + stride;
      const i3 = i2 + 1;
      indices[idx++] = i0;
      indices[idx++] = i1;
      indices[idx++] = i2;
      indices[idx++] = i1;
      indices[idx++] = i3;
      indices[idx++] = i2;
    }
  }
  return { positions, indices, cols: c, rows: r };
}

/**
 * Analytic smooth radial dome fallback when no external depth map is supplied.
 */
export function createRadialDomeDepth(width = 160, height = 200) {
  const values = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const dy = (y / Math.max(1, height - 1) - 0.44) / 0.42;
    for (let x = 0; x < width; x++) {
      const dx = (x / Math.max(1, width - 1) - 0.5) / 0.38;
      values[y * width + x] = clamp01(0.18 + 0.64 * Math.exp(-0.5 * (dx * dx + dy * dy)));
    }
  }
  return { width, height, values };
}

/**
 * Slightly dilate foreground silhouettes so depth edges fall cleanly outside subject contours.
 */
export function dilateDepthField(values, width, height, passes = 2) {
  const scratch = new Float32Array(values.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let best = values[y * width + x];
        for (let dy = -1; dy <= 1; dy++) {
          const yy = clamp(y + dy, 0, height - 1);
          for (let dx = -1; dx <= 1; dx++) {
            const xx = clamp(x + dx, 0, width - 1);
            const candidate = values[yy * width + xx];
            if (candidate > best) best = candidate;
          }
        }
        scratch[y * width + x] = best;
      }
    }
    values.set(scratch);
  }
  return values;
}

/**
 * Separable 3-tap binomial smoothing pass on a scalar depth field.
 */
export function smoothDepthField(values, width, height, passes = 3) {
  const scratch = new Float32Array(values.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const l = x > 0 ? values[row + x - 1] : values[row + x];
        const r = x + 1 < width ? values[row + x + 1] : values[row + x];
        scratch[row + x] = 0.25 * l + 0.5 * values[row + x] + 0.25 * r;
      }
    }
    for (let y = 0; y < height; y++) {
      const yU = y > 0 ? y - 1 : y;
      const yD = y + 1 < height ? y + 1 : y;
      const row = y * width;
      const rowU = yU * width;
      const rowD = yD * width;
      for (let x = 0; x < width; x++) {
        values[row + x] = 0.25 * scratch[rowU + x] + 0.5 * scratch[row + x] + 0.25 * scratch[rowD + x];
      }
    }
  }
  return values;
}

/**
 * Regularize raw depth arrays with dilation, smoothing, and percentile normalization.
 */
export function regularizeDepthField(raw, width, height) {
  const values = new Float32Array(raw);
  dilateDepthField(values, width, height, 2);
  smoothDepthField(values, width, height, 4);
  const sorted = Float32Array.from(values).sort();
  const lo = sorted[Math.floor(sorted.length * 0.02)] ?? 0;
  const hi = sorted[Math.floor(sorted.length * 0.98)] ?? 1;
  const span = Math.max(hi - lo, 1e-4);
  for (let i = 0; i < values.length; i++) {
    const norm = clamp01((values[i] - lo) / span);
    values[i] = clamp01(0.78 * smoothstep(0.16, 0.62, norm) + 0.22 * norm);
  }
  return { width, height, values };
}
