import {
  BASE_CAMERA_Z,
  clamp,
  computeFrustumPlaneScale,
  createLookAtMatrix,
  createPerspectiveMatrix,
  generatePlaneGrid,
  multiplyMat4,
} from './math.js';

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
