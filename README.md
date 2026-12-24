# `<depth-parallax-photo>`

A **zero-dependency, MIT-licensed, <10 KB gzipped** **WebGL2 client-side** Custom Element (`<depth-parallax-photo>`) for real-time 3D parallax camera motion from a single photo and grayscale depth map — running **Airplane Mode offline** in the browser with **no cloud upload**.

- **WebGL2 client-side & zero runtime dependencies** — raw WebGL2 / WebGL1 displaced mesh shader + Canvas 2D fallback (no Three.js bundle overhead or remote server calls).
- **100% private, Airplane Mode offline (`no cloud upload`)** — all depth buffer regularization, mesh displacement, and pointer/gyro rendering happen locally on the client GPU.
- **Edge-pinned displacement + overscan** — smoothstep edge pinning prevents background tearing or empty borders during wide camera tilts.
- **Smooth pointer, keyboard & gyroscope damping** — frame-rate independent exponential smoothing (`1 - exp(-lambda * dt)`), keyboard arrow navigation, and iOS `DeviceOrientationEvent.requestPermission()` support.
- **Accessible & battery-conscious** — honors `prefers-reduced-motion: reduce`, pauses `requestAnimationFrame` when offscreen (`IntersectionObserver`) or hidden, and exposes `role="group"` + `::part()` hooks.

> **Need automatic depth maps or 3D studio lighting from any single photo in your browser?**  
> Try client-side neural depth estimation, 3D camera orbit, and `9:16` vertical 3-second loop export (**no cloud upload**, no sign-up) at **[malette.app/3d-photo](https://malette.app/3d-photo/)**, or try **free browser 3D portrait relight** (**lift shadows without blowing out sky** highlights) at **[malette.app/relight](https://malette.app/relight/)**.

## Why `<depth-parallax-photo>` vs. Heavy 3D Engines or Cloud Video APIs?

| Approach | Bundle & Runtime Cost | Privacy & Offline Boundary | Edge Tearing & Mobile UX |
| :--- | :--- | :--- | :--- |
| **Full 3D Scene Engines (`Three.js` / `Babylon.js`)** | `~150–600 KB+` gzipped JS plus custom camera/material boilerplate | Client-side, but heavy parse/init overhead for a hero card or photo gallery | Requires manual overscan math, UV edge pinning, offscreen RAF pausing, and iOS gyro permission wiring |
| **Cloud AI Image-to-3D / Video Generators** | Per-render cloud GPU credits and multi-second queue wait | Uploads private portraits to remote servers; requires sign-up and connectivity | Outputs a fixed video clip — zero live pointer, touch, keyboard, or gyroscope tilt interaction |
| **`<depth-parallax-photo>` (`WebGL2 client-side`)** | **`<10 KB` gzipped**, `0` runtime dependencies, single `<depth-parallax-photo>` tag | **No cloud upload** — runs **Airplane Mode offline** (`0` network requests, WebGL1 & Canvas 2D fallback) | Smoothstep edge-pinned overscan prevents border tearing; built-in exponential damping, `IntersectionObserver` sleep, and `prefers-reduced-motion` support |

## Quick Start

### 1. HTML + ES Module

```html
<script type="module" src="./dist/depth-parallax-photo.min.js"></script>

<depth-parallax-photo
  src="./portrait.jpg"
  depth-src="./portrait-depth.png"
  motion="orbit"
  strength="0.65"
  aspect="4:5"
  alt="Studio portrait with 3D depth parallax"
></depth-parallax-photo>
```

### 2. JavaScript / TypeScript API

```js
import 'depth-parallax-photo';

const viewer = document.querySelector('depth-parallax-photo');

// Optional: inject a raw Float32Array depth buffer directly (normalized 0..1)
viewer.setDepthData(float32Values, 160, 200, true);

// Optional: enable mobile gyroscope tilt (must be triggered from a user gesture on iOS Safari)
button.addEventListener('click', () => viewer.requestGyroPermission());
```

## Attributes & Properties

| Attribute | Property | Default | Description |
| :--- | :--- | :--- | :--- |
| `src` | `src` | `""` | Source color image URL, blob URL, or data URL. |
| `depth-src` | `depthSrc` | `""` | Optional grayscale depth map (`white` = near, `black` = far). Falls back to an analytic smooth radial dome if omitted. |
| `motion` | `motion` | `"orbit"` | Idle camera preset: `"orbit"`, `"dolly"`, `"swing"`, or `"still"`. Automatically pauses under `prefers-reduced-motion: reduce`. |
| `strength` | `strength` | `0.65` | Displacement intensity (`0` to `1.5`). |
| `aspect` | `aspect` | `"auto"` | CSS aspect ratio (`"4:5"`, `"16:10"`, `"1:1"`, or `"auto"` to match natural image dimensions). |
| `gyro` | `gyro` | `false` | Boolean attribute enabling `deviceorientation` tilt parallax. |
| `mesh-density` | `meshDensity` | `128` | Displaced grid subdivisions per axis (`8` to `240`). |
| `disabled` | `disabled` | `false` | Disables pointer, keyboard, and gyroscope input. |
| `crossorigin` | `crossOrigin` | `""` | CORS mode (`"anonymous"` or `"use-credentials"`). |
| `preserve-drawing-buffer` | — | `false` | Enables `canvas.toDataURL()` / `captureStream()` readback. |
| `alt` | — | — | Accessible label applied to the internal interactive stage. |

## Methods & Events

- `setPointer(x, y, immediate?)` — Set normalized camera offset `x, y ∈ [-1, 1]`.
- `resetPose(immediate?)` — Ease back to center `(0, 0)`.
- `setDepthData(values, width, height, regularize?)` — Upload a `Float32Array` (`0..1`) depth map directly without encoding an image. When `regularize` is `true`, applies foreground dilation + separable smoothing to reduce halo artifacts.
- `requestGyroPermission()` — Requests `DeviceOrientationEvent.requestPermission()` where required and enables `gyro`.
- `getState()` — Returns `{ renderer, motion, strength, pointerX, pointerY, hasImage, hasDepth, reducedMotion }`.
- Events: `depth-parallax-ready` (`{ renderer, width, height, hasDepthMap }`), `depth-parallax-error` (`{ message }`).

## Styling Hooks

```css
depth-parallax-photo {
  max-width: 480px;
  --dpp-radius: 16px;
  --dpp-bg: #0c0d10;
  --dpp-focus-color: #7cb4ff;
}

depth-parallax-photo::part(stage) {
  border: 1px solid rgba(255, 255, 255, 0.12);
}
```

## Depth Map Format & Free Client-Side Browser Tools

`<depth-parallax-photo>` expects a standard grayscale depth map where brighter pixels (`255`) sit closer to the camera and darker pixels (`0`) sit farther back.

You can generate depth maps with any monocular depth model (such as Depth Anything v2 or MiDaS), or use the free client-side photo utilities below directly in your browser (**no cloud upload**, no sign-up):

| Free Browser Tool | URL | What It Runs Client-Side |
| :--- | :--- | :--- |
| **3D Photo Depth Parallax** | **[malette.app/3d-photo/](https://malette.app/3d-photo/)** | Upload any photo, compute monocular depth locally in the browser, preview 3D camera motion, and export a `9:16` vertical 3-second video loop or PNG. |
| **Free Browser 3D Portrait Relight** | **[malette.app/relight/](https://malette.app/relight/)** | Interactive **WebGL2 client-side** 3D studio lighting to rescue dark backlit portraits and **lift shadows without blowing out sky** highlights (**no cloud upload**, no watermark). |
| **Before & After Split / Wipe Video** | **[malette.app/compare/](https://malette.app/compare/)** | Draggable before/after split comparison card (`16:10`, `4:5`, `9:16`) and 3-second wipe video exporter. |
| **Lossless EXIF, GPS & C2PA Cleaner** | **[malette.app/exif-cleaner/](https://malette.app/exif-cleaner/)** | Inspect container byte offsets and strip EXIF, GPS, and C2PA metadata **Airplane Mode offline** without re-encoding pixels. |

## Local Development & Offline Demo

```bash
npm run build         # Bundles dist/depth-parallax-photo.min.js and verifies <15 KB gzip budget
npm test              # Runs zero-dependency Node unit & hygiene tests
npm run test:browser  # Runs offline Playwright WebGL checks across desktop & mobile viewports
npm run demo          # Serves the 100% offline interactive demo at http://127.0.0.1:4173/demo/
```

## License

MIT — see [LICENSE](./LICENSE).
