# `<depth-parallax-photo>`

A **zero-dependency, MIT-licensed, <10 KB gzipped** WebGL Custom Element (`<depth-parallax-photo>`) for real-time 3D parallax rendering from a single photo and grayscale depth map.

- **Zero runtime dependencies** — raw WebGL2/WebGL1 displaced mesh shader + Canvas 2D fallback (no Three.js bundle overhead).
- **Edge-pinned displacement + overscan** — smoothstep edge pinning prevents background tearing or empty borders during wide camera tilts.
- **Smooth pointer, keyboard & gyroscope damping** — frame-rate independent exponential smoothing (`1 - exp(-lambda * dt)`), keyboard arrow navigation, and iOS `DeviceOrientationEvent.requestPermission()` support.
- **Accessible & battery-conscious** — honors `prefers-reduced-motion: reduce`, pauses `requestAnimationFrame` when offscreen (`IntersectionObserver`) or hidden, and exposes `role="group"` + `::part()` hooks.

> **Need automatic depth maps from any single photo in the browser?**  
> Try the full interactive client-side studio (in-browser neural depth estimation, 3D portrait relighting, and WebM/PNG export) at **[malette.app/3d-photo](https://malette.app/3d-photo/)** and **[malette.app/relight](https://malette.app/relight/)**.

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

## Depth Map Format & Generating Depth Maps

`<depth-parallax-photo>` expects a standard grayscale depth map where brighter pixels (`255`) sit closer to the camera and darker pixels (`0`) sit farther back.

You can generate depth maps with any monocular depth model (such as Depth Anything v2 or MiDaS), or test immediately in your browser with client-side neural depth estimation and 3D lighting at:

- **[https://malette.app/3d-photo/](https://malette.app/3d-photo/)** — Upload any photo, compute depth locally in the browser, preview 3D camera motion, and export PNG/WebM.
- **[https://malette.app/relight/](https://malette.app/relight/)** — Real-time browser 3D portrait relighting.

## Local Development & Offline Demo

```bash
npm run build   # Bundles dist/depth-parallax-photo.min.js and verifies <15 KB gzip budget
npm test        # Runs zero-dependency Node unit & hygiene tests
npm run demo    # Serves the 100% offline interactive demo at http://127.0.0.1:4173/demo/
```

## License

MIT — see [LICENSE](./LICENSE).
