import {
  VALID_MOTIONS,
  clamp,
  clamp01,
  computeCameraPose,
  createRadialDomeDepth,
  damp,
  mapGyroToPointer,
  regularizeDepthField,
  resolveAspectRatio,
} from './math.js';
import { ParallaxRenderer } from './webgl.js';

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
