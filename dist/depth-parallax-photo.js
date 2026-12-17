// depth-parallax-photo (MIT License) — zero-dependency WebGL 3D depth parallax component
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

const VERT_SOURCE = `
attribute vec2 aPosition;
uniform sampler2D uDepthTex;
uniform mat4 uViewProj;
uniform vec2 uPlaneScale;
uniform float uStrength;
uniform float uZoom;
varying vec2 vUv;

void main() {
  vec2 uv = aPosition + 0.5;
  vUv = uv;
  float depth = texture2D(uDepthTex, uv).r;
  float edgeX = smoothstep(0.0, 0.055, uv.x) * smoothstep(0.0, 0.055, 1.0 - uv.x);
  float edgeY = smoothstep(0.0, 0.055, uv.y) * smoothstep(0.0, 0.055, 1.0 - uv.y);
  float edgePin = edgeX * edgeY;
  vec3 displaced = vec3(
    aPosition.x * uPlaneScale.x * uZoom,
    aPosition.y * uPlaneScale.y * uZoom,
    (depth - 0.42) * uStrength * edgePin
  );
  gl_Position = uViewProj * vec4(displaced, 1.0);
}
`;

const FRAG_SOURCE = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uColorTex;
varying vec2 vUv;

void main() {
  vec2 clampedUv = clamp(vUv, vec2(0.001), vec2(0.999));
  gl_FragColor = vec4(texture2D(uColorTex, clampedUv).rgb, 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Unable to create shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Shader compile error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function linkProgram(gl, vsSource, fsSource) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error('Unable to create WebGL program');
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) || 'Program link error';
    gl.deleteProgram(program);
    throw new Error(info);
  }
  return program;
}

function createLinearTexture(gl) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}

export class ParallaxRenderer {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.density = clamp(Math.round(options.meshDensity || 128), 8, 240);
    this.preserveDrawingBuffer = Boolean(options.preserveDrawingBuffer);
    this.mode = 'none';
    this.gl = null;
    this.ctx2d = null;
    this.program = null;
    this.posBuffer = null;
    this.indexBuffer = null;
    this.indexCount = 0;
    this.colorTex = null;
    this.depthTex = null;
    this.colorSource = null;
    this.uniforms = null;
    this.attribLoc = -1;
    this.init();
  }

  init() {
    this.dispose();
    const attrs = {
      alpha: false,
      antialias: true,
      depth: true,
      preserveDrawingBuffer: this.preserveDrawingBuffer,
      powerPreference: 'high-performance',
    };
    let gl = null;
    try {
      gl = this.canvas.getContext('webgl2', attrs) || this.canvas.getContext('webgl', attrs);
      if (gl && gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 1) {
        gl = null;
      }
    } catch {
      gl = null;
    }

    if (gl) {
      try {
        const program = linkProgram(gl, VERT_SOURCE, FRAG_SOURCE);
        const grid = generatePlaneGrid(this.density, this.density);
        const posBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, grid.positions, gl.STATIC_DRAW);

        const indexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, grid.indices, gl.STATIC_DRAW);

        const attribLoc = gl.getAttribLocation(program, 'aPosition');
        const uniforms = {
          uColorTex: gl.getUniformLocation(program, 'uColorTex'),
          uDepthTex: gl.getUniformLocation(program, 'uDepthTex'),
          uViewProj: gl.getUniformLocation(program, 'uViewProj'),
          uPlaneScale: gl.getUniformLocation(program, 'uPlaneScale'),
          uStrength: gl.getUniformLocation(program, 'uStrength'),
          uZoom: gl.getUniformLocation(program, 'uZoom'),
        };

        this.gl = gl;
        this.program = program;
        this.posBuffer = posBuffer;
        this.indexBuffer = indexBuffer;
        this.indexCount = grid.indices.length;
        this.attribLoc = attribLoc;
        this.uniforms = uniforms;
        this.colorTex = createLinearTexture(gl);
        this.depthTex = createLinearTexture(gl);
        this.mode = 'webgl';
        gl.enable(gl.DEPTH_TEST);
        gl.clearColor(0.047, 0.051, 0.063, 1);
        return;
      } catch {
        this.dispose();
      }
    }

    this.ctx2d = this.canvas.getContext('2d');
    this.mode = this.ctx2d ? '2d' : 'none';
  }

  setMeshDensity(density) {
    const next = clamp(Math.round(density || 128), 8, 240);
    if (next === this.density) return;
    this.density = next;
    if (this.gl && this.posBuffer && this.indexBuffer) {
      const gl = this.gl;
      const grid = generatePlaneGrid(next, next);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, grid.positions, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, grid.indices, gl.STATIC_DRAW);
      this.indexCount = grid.indices.length;
    }
  }

  uploadColor(source) {
    this.colorSource = source;
    if (!this.gl || !this.colorTex || !source) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  uploadDepth(source) {
    if (!this.gl || !this.depthTex || !source) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  uploadDepthBytes(bytes, width, height) {
    if (!this.gl || !this.depthTex || !bytes) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, width, height, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, bytes);
  }

  resize(cssWidth, cssHeight, maxDpr = 2) {
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, maxDpr);
    const w = Math.max(1, Math.round(cssWidth * dpr));
    const h = Math.max(1, Math.round(cssHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    return { width: w, height: h };
  }

  render(pose, strength = 0.65, reveal = 1) {
    const w = Math.max(1, this.canvas.width);
    const h = Math.max(1, this.canvas.height);
    if (this.mode === 'webgl' && this.gl && this.program) {
      const gl = this.gl;
      const viewAspect = w / h;
      const proj = createPerspectiveMatrix(pose.fov, viewAspect, 0.1, 10);
      const view = createLookAtMatrix(pose.camX, pose.camY, pose.camZ, 0, 0, 0);
      const viewProj = multiplyMat4(proj, view);
      const planeScale = computeFrustumPlaneScale(pose.fov, BASE_CAMERA_Z, viewAspect);
      const ratio = clamp(strength, 0, 1.5);
      const uStrength = (0.004 + 0.122 * ratio) * clamp(reveal, 0, 1);

      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.program);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
      gl.enableVertexAttribArray(this.attribLoc);
      gl.vertexAttribPointer(this.attribLoc, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
      gl.uniform1i(this.uniforms.uColorTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
      gl.uniform1i(this.uniforms.uDepthTex, 1);

      gl.uniformMatrix4fv(this.uniforms.uViewProj, false, viewProj);
      gl.uniform2f(this.uniforms.uPlaneScale, planeScale.width, planeScale.height);
      gl.uniform1f(this.uniforms.uStrength, uStrength);
      gl.uniform1f(this.uniforms.uZoom, 1.03);

      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
      return;
    }

    if (this.mode === '2d' && this.ctx2d && this.colorSource) {
      const ctx = this.ctx2d;
      ctx.fillStyle = '#0c0d10';
      ctx.fillRect(0, 0, w, h);
      const srcW = this.colorSource.naturalWidth || this.colorSource.width || w;
      const srcH = this.colorSource.naturalHeight || this.colorSource.height || h;
      const cover = Math.max(w / srcW, h / srcH);
      const drawW = srcW * cover;
      const drawH = srcH * cover;
      const zoom = Math.max(1.03, (BASE_CAMERA_Z / Math.max(1.2, pose.camZ)) * 1.03);
      const shift = clamp(strength, 0, 1.5) * clamp(reveal, 0, 1) * Math.min(w, h) * 0.032;
      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      ctx.scale(zoom, zoom);
      ctx.drawImage(
        this.colorSource,
        -drawW * 0.5 - pose.camX * shift * 0.45,
        -drawH * 0.5 + pose.camY * shift * 0.45,
        drawW,
        drawH,
      );
      ctx.restore();
    }
  }

  dispose() {
    if (this.gl) {
      const gl = this.gl;
      if (this.colorTex) gl.deleteTexture(this.colorTex);
      if (this.depthTex) gl.deleteTexture(this.depthTex);
      if (this.posBuffer) gl.deleteBuffer(this.posBuffer);
      if (this.indexBuffer) gl.deleteBuffer(this.indexBuffer);
      if (this.program) gl.deleteProgram(this.program);
    }
    this.gl = null;
    this.ctx2d = null;
    this.program = null;
    this.posBuffer = null;
    this.indexBuffer = null;
    this.colorTex = null;
    this.depthTex = null;
    this.uniforms = null;
    this.indexCount = 0;
    this.mode = 'none';
  }
}

const STYLES = `
:host {
  display: block;
  position: relative;
  width: 100%;
  aspect-ratio: var(--dpp-aspect, 4 / 5);
  overflow: hidden;
  border-radius: var(--dpp-radius, 12px);
  background: var(--dpp-bg, #0c0d10);
  contain: layout paint;
}
:host([hidden]) {
  display: none;
}
.stage {
  position: relative;
  width: 100%;
  height: 100%;
  outline: none;
  touch-action: none;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
}
.stage[data-dragging="1"] {
  cursor: grabbing;
}
:host([disabled]) .stage {
  cursor: default;
  touch-action: auto;
}
.stage:focus-visible {
  box-shadow: inset 0 0 0 2px var(--dpp-focus-color, rgba(255, 255, 255, 0.85));
}
canvas {
  display: block;
  width: 100%;
  height: 100%;
}
::slotted(*) {
  position: relative;
  z-index: 1;
}
`;

const TEMPLATE_HTML = `
<div class="stage" part="stage" role="group" tabindex="0">
  <canvas part="canvas"></canvas>
  <slot></slot>
</div>
`;

let sharedSheet = null;
let sharedTemplate = null;

function getTemplate() {
  if (!sharedTemplate && typeof document !== 'undefined') {
    sharedTemplate = document.createElement('template');
    sharedTemplate.innerHTML = TEMPLATE_HTML;
  }
  return sharedTemplate;
}

function getSharedSheet() {
  if (!sharedSheet && typeof CSSStyleSheet !== 'undefined') {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLES);
      sharedSheet = sheet;
    } catch {
      sharedSheet = null;
    }
  }
  return sharedSheet;
}

async function loadImageSource(src, crossOrigin) {
  if (typeof src !== 'string' || !src) throw new Error('Image source is empty');
  const isLocal = src.startsWith('blob:') || src.startsWith('data:');
  const attempt = async (target, corsMode) => {
    const img = new Image();
    if (corsMode) img.crossOrigin = corsMode;
    img.decoding = 'async';
    img.src = target;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) {
      throw new Error('Decoded image has zero dimensions');
    }
    return img;
  };
  const resolvedCors =
    crossOrigin ||
    (!isLocal && typeof location !== 'undefined' && new URL(src, location.href).origin !== location.origin
      ? 'anonymous'
      : '');
  try {
    return { img: await attempt(src, resolvedCors), revokeUrl: '' };
  } catch (err) {
    if (isLocal || typeof fetch !== 'function') throw err;
    const res = await fetch(src, { mode: 'cors' });
    if (!res.ok) throw err;
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    try {
      return { img: await attempt(blobUrl, ''), revokeUrl: blobUrl };
    } catch (innerErr) {
      URL.revokeObjectURL(blobUrl);
      throw innerErr;
    }
  }
}

function depthFloatToBytes(values) {
  const bytes = new Uint8Array(values.length);
  for (let i = 0; i < values.length; i++) {
    bytes[i] = Math.round(clamp01(values[i]) * 255);
  }
  return bytes;
}

const BaseHTMLElement = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};

export class DepthParallaxPhotoElement extends BaseHTMLElement {
  static observedAttributes = [
    'src',
    'depth-src',
    'strength',
    'motion',
    'aspect',
    'gyro',
    'mesh-density',
    'crossorigin',
    'disabled',
    'alt',
    'preserve-drawing-buffer',
  ];

  #stage = null;
  #canvas = null;
  #renderer = null;
  #colorImage = null;
  #depthImage = null;
  #customDepth = null;
  #depthReady = false;
  #loadToken = 0;
  #rafId = 0;
  #lastTick = 0;
  #phase = 0;
  #targetX = 0;
  #targetY = 0;
  #smoothX = 0;
  #smoothY = 0;
  #depthReveal = 1;
  #revealingDepth = false;
  #needsDraw = true;
  #isVisible = true;
  #prefersReducedMotion = false;
  #gyroBaseline = null;
  #gyroListening = false;
  #resizeObserver = null;
  #intersectionObserver = null;
  #motionMql = null;
  #boundListeners = false;

  constructor() {
    super();
    if (typeof this.attachShadow !== 'function') return;
    const root = this.attachShadow({ mode: 'open', delegatesFocus: true });
    const sheet = getSharedSheet();
    if (sheet && 'adoptedStyleSheets' in root) {
      root.adoptedStyleSheets = [sheet];
    } else {
      const style = document.createElement('style');
      style.textContent = STYLES;
      root.append(style);
    }
    const tpl = getTemplate();
    if (tpl) root.append(tpl.content.cloneNode(true));
    this.#stage = root.querySelector('.stage');
    this.#canvas = root.querySelector('canvas');
  }

  get src() { return this.getAttribute('src') ?? ''; }
  set src(val) {
    if (val) this.setAttribute('src', String(val));
    else this.removeAttribute('src');
  }

  get depthSrc() { return this.getAttribute('depth-src') ?? ''; }
  set depthSrc(val) {
    if (val) this.setAttribute('depth-src', String(val));
    else this.removeAttribute('depth-src');
  }

  get strength() {
    const raw = Number(this.getAttribute('strength'));
    return Number.isFinite(raw) ? clamp(raw, 0, 1.5) : 0.65;
  }
  set strength(val) {
    const num = Number(val);
    if (Number.isFinite(num)) this.setAttribute('strength', String(clamp(num, 0, 1.5)));
  }

  get motion() {
    const raw = this.getAttribute('motion') || 'orbit';
    return VALID_MOTIONS.includes(raw) ? raw : 'orbit';
  }
  set motion(val) {
    const next = VALID_MOTIONS.includes(val) ? val : 'orbit';
    this.setAttribute('motion', next);
  }

  get aspect() { return this.getAttribute('aspect') ?? 'auto'; }
  set aspect(val) {
    if (val) this.setAttribute('aspect', String(val));
    else this.removeAttribute('aspect');
  }

  get gyro() { return this.hasAttribute('gyro'); }
  set gyro(on) { this.toggleAttribute('gyro', Boolean(on)); }

  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(on) { this.toggleAttribute('disabled', Boolean(on)); }

  get meshDensity() {
    const raw = Number(this.getAttribute('mesh-density'));
    return Number.isFinite(raw) ? clamp(Math.round(raw), 8, 240) : 128;
  }
  set meshDensity(val) {
    const num = Number(val);
    if (Number.isFinite(num)) this.setAttribute('mesh-density', String(clamp(Math.round(num), 8, 240)));
  }

  get crossOrigin() { return this.getAttribute('crossorigin') ?? ''; }
  set crossOrigin(val) {
    if (val) this.setAttribute('crossorigin', String(val));
    else this.removeAttribute('crossorigin');
  }

  connectedCallback() {
    if (!this.#canvas || !this.#stage) return;
    if (!this.#renderer) {
      this.#renderer = new ParallaxRenderer(this.#canvas, {
        meshDensity: this.meshDensity,
        preserveDrawingBuffer: this.hasAttribute('preserve-drawing-buffer'),
      });
    }
    this.#syncAriaLabel();
    this.#syncAspectStyle();
    this.#attachDomObservers();
    this.#attachInteractionListeners();
    this.#syncGyroListener();

    if (this.src && !this.#colorImage) {
      void this.#reloadAssets();
    } else if (this.#colorImage) {
      this.#reuploadCachedTextures();
      this.#resizeCanvas();
      this.#renderNow();
    } else {
      this.#resizeCanvas();
    }
    this.#ensureLoop();
  }

  disconnectedCallback() {
    this.#stopLoop();
    this.#detachGyroListener();
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    this.#intersectionObserver?.disconnect();
    this.#intersectionObserver = null;
    if (this.#motionMql) {
      this.#motionMql.removeEventListener('change', this.#onMotionPrefChange);
      this.#motionMql = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.#onVisibilityChange);
    }
    if (this.#renderer) {
      this.#renderer.dispose();
      this.#renderer = null;
    }
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal === newVal) return;
    if (name === 'alt') {
      this.#syncAriaLabel();
      return;
    }
    if (name === 'aspect') {
      this.#syncAspectStyle();
      this.#resizeCanvas();
      this.#renderNow();
      return;
    }
    if (name === 'strength' || name === 'motion') {
      this.#needsDraw = true;
      if (this.isConnected) {
        this.#renderNow();
        this.#ensureLoop();
      }
      return;
    }
    if (name === 'mesh-density') {
      this.#renderer?.setMeshDensity(this.meshDensity);
      this.#needsDraw = true;
      if (this.isConnected) this.#renderNow();
      return;
    }
    if (name === 'gyro') {
      this.#syncGyroListener();
      return;
    }
    if (name === 'preserve-drawing-buffer' && this.isConnected && this.#stage && this.#canvas) {
      this.#renderer?.dispose();
      const freshCanvas = document.createElement('canvas');
      freshCanvas.setAttribute('part', 'canvas');
      this.#canvas.replaceWith(freshCanvas);
      this.#canvas = freshCanvas;
      this.#bindCanvasEvents(freshCanvas);
      this.#renderer = new ParallaxRenderer(freshCanvas, {
        meshDensity: this.meshDensity,
        preserveDrawingBuffer: this.hasAttribute('preserve-drawing-buffer'),
      });
      this.#reuploadCachedTextures();
      this.#resizeCanvas();
      this.#renderNow();
      return;
    }
    if (name === 'depth-src') {
      this.#customDepth = null;
      this.#depthImage = null;
    }
    if ((name === 'src' || name === 'depth-src' || name === 'crossorigin') && this.isConnected) {
      void this.#reloadAssets();
    }
  }

  setPointer(x, y, immediate = false) {
    this.#targetX = clamp(Number(x) || 0, -1, 1);
    this.#targetY = clamp(Number(y) || 0, -1, 1);
    if (immediate) {
      this.#smoothX = this.#targetX;
      this.#smoothY = this.#targetY;
      this.#renderNow();
    } else {
      this.#needsDraw = true;
      this.#ensureLoop();
    }
  }

  resetPose(immediate = false) {
    this.setPointer(0, 0, immediate);
  }

  setDepthData(values, width, height, regularize = false) {
    const processed = regularize
      ? regularizeDepthField(values, width, height)
      : { width, height, values };
    const bytes = depthFloatToBytes(processed.values);
    this.#customDepth = { bytes, width: processed.width, height: processed.height };
    this.#depthImage = null;
    this.#depthReady = true;
    if (!this.#renderer) return;
    this.#renderer.uploadDepthBytes(bytes, processed.width, processed.height);
    this.#needsDraw = true;
    this.#renderNow();
  }

  async requestGyroPermission() {
    if (typeof DeviceOrientationEvent === 'undefined') return 'unsupported';
    const ctor = DeviceOrientationEvent;
    if (typeof ctor.requestPermission === 'function') {
      const result = await ctor.requestPermission();
      if (result === 'granted') {
        this.gyro = true;
      }
      return result;
    }
    this.gyro = true;
    return 'granted';
  }

  getState() {
    return {
      renderer: this.#renderer?.mode || 'none',
      motion: this.motion,
      strength: this.strength,
      pointerX: this.#smoothX,
      pointerY: this.#smoothY,
      hasImage: Boolean(this.#colorImage),
      hasDepth: this.#depthReady,
      reducedMotion: this.#prefersReducedMotion,
    };
  }

  #syncAriaLabel() {
    if (!this.#stage) return;
    const alt = this.getAttribute('alt');
    this.#stage.setAttribute('aria-label', alt || 'Interactive 3D depth parallax photo');
  }

  #syncAspectStyle() {
    const ratio = resolveAspectRatio(
      this.aspect,
      this.#colorImage?.naturalWidth || 0,
      this.#colorImage?.naturalHeight || 0,
    );
    this.style.setProperty('--dpp-aspect', String(ratio));
  }

  #resizeCanvas() {
    if (!this.#renderer || !this.#stage) return;
    const rect = this.#stage.getBoundingClientRect();
    const w = rect.width || this.clientWidth || 320;
    const h = rect.height || this.clientHeight || 400;
    this.#renderer.resize(w, h, 2);
    this.#needsDraw = true;
  }

  #reuploadCachedTextures() {
    if (!this.#renderer) return;
    if (this.#colorImage) {
      this.#renderer.uploadColor(this.#colorImage);
    }
    if (this.#depthImage) {
      this.#renderer.uploadDepth(this.#depthImage);
      this.#depthReady = true;
    } else if (this.#customDepth) {
      this.#renderer.uploadDepthBytes(
        this.#customDepth.bytes,
        this.#customDepth.width,
        this.#customDepth.height,
      );
      this.#depthReady = true;
    } else {
      const dome = createRadialDomeDepth(160, 200);
      this.#renderer.uploadDepthBytes(depthFloatToBytes(dome.values), dome.width, dome.height);
      this.#depthReady = false;
    }
  }

  #renderNow() {
    if (!this.#renderer || !this.#colorImage) return;
    const effectiveMotion = this.#prefersReducedMotion ? 'still' : this.motion;
    const pose = computeCameraPose(
      effectiveMotion,
      this.#phase,
      this.#smoothX,
      this.#smoothY,
      this.strength,
    );
    this.#renderer.render(pose, this.strength, this.#depthReveal);
    this.#needsDraw = false;
  }

  async #reloadAssets() {
    if (!this.#renderer) return;
    if (!this.src) {
      this.#loadToken++;
      this.#colorImage = null;
      this.#depthImage = null;
      this.#depthReady = Boolean(this.#customDepth);
      return;
    }
    const token = ++this.#loadToken;
    let colorRevoke = '';
    let depthRevoke = '';
    try {
      const colorPromise = loadImageSource(this.src, this.crossOrigin);
      const depthPromise = this.depthSrc
        ? loadImageSource(this.depthSrc, this.crossOrigin).catch(() => null)
        : Promise.resolve(null);

      const [colorRes, depthRes] = await Promise.all([colorPromise, depthPromise]);
      colorRevoke = colorRes.revokeUrl;
      depthRevoke = depthRes?.revokeUrl || '';

      if (token !== this.#loadToken || !this.isConnected || !this.#renderer) {
        if (colorRevoke) URL.revokeObjectURL(colorRevoke);
        if (depthRevoke) URL.revokeObjectURL(depthRevoke);
        return;
      }

      this.#colorImage = colorRes.img;
      this.#depthImage = depthRes?.img || null;
      if (this.#depthImage) {
        this.#customDepth = null;
      }
      this.#reuploadCachedTextures();

      if (colorRevoke) URL.revokeObjectURL(colorRevoke);
      if (depthRevoke) URL.revokeObjectURL(depthRevoke);

      this.#syncAspectStyle();
      this.#resizeCanvas();
      this.#depthReveal = this.#prefersReducedMotion ? 1 : 0.05;
      this.#revealingDepth = !this.#prefersReducedMotion;
      this.#renderNow();

      this.dispatchEvent(
        new CustomEvent('depth-parallax-ready', {
          bubbles: true,
          composed: true,
          detail: {
            renderer: this.#renderer.mode,
            width: colorRes.img.naturalWidth,
            height: colorRes.img.naturalHeight,
            hasDepthMap: this.#depthReady,
          },
        }),
      );
      this.#ensureLoop();
    } catch (err) {
      if (colorRevoke) URL.revokeObjectURL(colorRevoke);
      if (depthRevoke) URL.revokeObjectURL(depthRevoke);
      if (token !== this.#loadToken) return;
      this.dispatchEvent(
        new CustomEvent('depth-parallax-error', {
          bubbles: true,
          composed: true,
          detail: { message: err instanceof Error ? err.message : 'Failed to load parallax assets' },
        }),
      );
    }
  }

  #onMotionPrefChange = (ev) => {
    this.#prefersReducedMotion = Boolean(ev.matches);
    if (this.#prefersReducedMotion) {
      this.#depthReveal = 1;
      this.#revealingDepth = false;
    }
    this.#needsDraw = true;
    this.#renderNow();
    this.#ensureLoop();
  };

  #onVisibilityChange = () => {
    if (typeof document !== 'undefined' && !document.hidden) {
      this.#lastTick = performance.now();
      this.#needsDraw = true;
      this.#ensureLoop();
    } else {
      this.#stopLoop();
    }
  };

  #onDeviceOrientation = (ev) => {
    if (!this.gyro || this.disabled) return;
    if (ev.beta == null || ev.gamma == null) return;
    if (!this.#gyroBaseline) {
      this.#gyroBaseline = { beta: ev.beta, gamma: ev.gamma };
    }
    const mapped = mapGyroToPointer(ev.beta, ev.gamma, this.#gyroBaseline);
    this.#targetX = mapped.x;
    this.#targetY = mapped.y;
    this.#needsDraw = true;
    this.#ensureLoop();
  };

  #syncGyroListener() {
    if (typeof window === 'undefined') return;
    if (this.gyro && this.isConnected) {
      if (!this.#gyroListening) {
        this.#gyroBaseline = null;
        window.addEventListener('deviceorientation', this.#onDeviceOrientation);
        this.#gyroListening = true;
      }
    } else {
      this.#detachGyroListener();
    }
  }

  #detachGyroListener() {
    if (this.#gyroListening && typeof window !== 'undefined') {
      window.removeEventListener('deviceorientation', this.#onDeviceOrientation);
      this.#gyroListening = false;
      this.#gyroBaseline = null;
    }
  }

  #attachDomObservers() {
    if (typeof ResizeObserver !== 'undefined' && !this.#resizeObserver && this.#stage) {
      this.#resizeObserver = new ResizeObserver(() => {
        this.#resizeCanvas();
        this.#renderNow();
      });
      this.#resizeObserver.observe(this.#stage);
    }
    if (typeof IntersectionObserver !== 'undefined' && !this.#intersectionObserver) {
      this.#intersectionObserver = new IntersectionObserver((entries) => {
        const entry = entries[0];
        this.#isVisible = entry ? entry.isIntersecting : true;
        if (this.#isVisible) {
          this.#lastTick = performance.now();
          this.#ensureLoop();
        } else {
          this.#stopLoop();
        }
      });
      this.#intersectionObserver.observe(this);
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !this.#motionMql) {
      this.#motionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.#prefersReducedMotion = this.#motionMql.matches;
      this.#motionMql.addEventListener('change', this.#onMotionPrefChange);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.#onVisibilityChange);
    }
  }

  #bindCanvasEvents(canvas) {
    canvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      this.#stopLoop();
    });

    canvas.addEventListener('webglcontextrestored', () => {
      if (!this.#renderer) return;
      this.#renderer.init();
      this.#reuploadCachedTextures();
      this.#resizeCanvas();
      this.#renderNow();
      this.#ensureLoop();
    });
  }

  #attachInteractionListeners() {
    if (this.#boundListeners || !this.#stage || !this.#canvas) return;
    this.#boundListeners = true;
    const stage = this.#stage;

    const updateFromClient = (clientX, clientY) => {
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      this.#targetX = clamp(((clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
      this.#targetY = clamp((0.5 - (clientY - rect.top) / rect.height) * 2, -1, 1);
      this.#needsDraw = true;
      this.#ensureLoop();
    };

    stage.addEventListener('pointerdown', (ev) => {
      if (this.disabled || !ev.isPrimary || ev.button !== 0) return;
      stage.setPointerCapture?.(ev.pointerId);
      stage.dataset.dragging = '1';
      updateFromClient(ev.clientX, ev.clientY);
    });

    stage.addEventListener('pointermove', (ev) => {
      if (this.disabled) return;
      if (ev.pointerType === 'mouse' || stage.dataset.dragging === '1') {
        updateFromClient(ev.clientX, ev.clientY);
      }
    });

    const endDrag = (ev) => {
      if (stage.hasPointerCapture?.(ev.pointerId)) {
        stage.releasePointerCapture(ev.pointerId);
      }
      delete stage.dataset.dragging;
    };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);

    stage.addEventListener('pointerleave', () => {
      if (stage.dataset.dragging !== '1' && !this.gyro) {
        this.#targetX = 0;
        this.#targetY = 0;
        this.#needsDraw = true;
        this.#ensureLoop();
      }
    });

    stage.addEventListener('dblclick', () => {
      if (!this.disabled) this.resetPose();
    });

    stage.addEventListener('keydown', (ev) => {
      if (this.disabled) return;
      const step = 0.2;
      if (ev.key === 'ArrowLeft') this.#targetX = clamp(this.#targetX - step, -1, 1);
      else if (ev.key === 'ArrowRight') this.#targetX = clamp(this.#targetX + step, -1, 1);
      else if (ev.key === 'ArrowUp') this.#targetY = clamp(this.#targetY + step, -1, 1);
      else if (ev.key === 'ArrowDown') this.#targetY = clamp(this.#targetY - step, -1, 1);
      else if (ev.key === 'Home') {
        this.#targetX = 0;
        this.#targetY = 0;
      } else return;
      ev.preventDefault();
      this.#needsDraw = true;
      this.#ensureLoop();
    });

    this.#bindCanvasEvents(this.#canvas);
  }

  #needsAnimation() {
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (!this.isConnected || hidden || !this.#isVisible || !this.#colorImage) return false;
    const effectiveMotion = this.#prefersReducedMotion ? 'still' : this.motion;
    const animating = effectiveMotion !== 'still';
    const settling =
      Math.abs(this.#targetX - this.#smoothX) >= 0.0005 ||
      Math.abs(this.#targetY - this.#smoothY) >= 0.0005;
    return animating || settling || this.#revealingDepth || this.#needsDraw;
  }

  #ensureLoop() {
    if (this.#rafId || typeof requestAnimationFrame !== 'function') return;
    if (!this.#needsAnimation()) return;
    this.#lastTick = performance.now();
    const tick = (now) => {
      this.#rafId = 0;
      if (!this.isConnected) return;
      const hidden = typeof document !== 'undefined' && document.hidden;
      if (hidden || !this.#isVisible || !this.#colorImage) return;

      const dt = Math.min(0.05, Math.max(0, (now - this.#lastTick) / 1000));
      this.#lastTick = now;

      const effectiveMotion = this.#prefersReducedMotion ? 'still' : this.motion;
      const animating = effectiveMotion !== 'still';
      const settling =
        Math.abs(this.#targetX - this.#smoothX) >= 0.0005 ||
        Math.abs(this.#targetY - this.#smoothY) >= 0.0005;

      if (this.#revealingDepth) {
        this.#depthReveal = Math.min(1, this.#depthReveal + dt / 0.28);
        if (this.#depthReveal >= 1) this.#revealingDepth = false;
        this.#needsDraw = true;
      }
      if (animating) {
        this.#phase = (this.#phase + dt * 1.45) % (Math.PI * 2);
      }
      if (settling) {
        this.#smoothX = damp(this.#smoothX, this.#targetX, 11, dt);
        this.#smoothY = damp(this.#smoothY, this.#targetY, 11, dt);
      } else {
        this.#smoothX = this.#targetX;
        this.#smoothY = this.#targetY;
      }

      if (animating || settling || this.#revealingDepth || this.#needsDraw) {
        this.#renderNow();
      }

      // Only continue scheduling RAF frames when motion/damping/reveal remains active
      const stillSettling =
        Math.abs(this.#targetX - this.#smoothX) >= 0.0005 ||
        Math.abs(this.#targetY - this.#smoothY) >= 0.0005;
      if (animating || stillSettling || this.#revealingDepth || this.#needsDraw) {
        this.#rafId = requestAnimationFrame(tick);
      }
    };
    this.#rafId = requestAnimationFrame(tick);
  }

  #stopLoop() {
    if (this.#rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.#rafId);
    }
    this.#rafId = 0;
  }
}

export function registerDepthParallaxPhoto(tagName = 'depth-parallax-photo') {
  if (typeof customElements === 'undefined') return false;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, DepthParallaxPhotoElement);
    return true;
  }
  return false;
}

if (typeof customElements !== 'undefined') {
  registerDepthParallaxPhoto('depth-parallax-photo');
}
