# Show HN Draft

## Title Options

1. `Show HN: <depth-parallax-photo> – Zero-dependency <10KB WebGL 3D photo parallax component`
2. `Show HN: A 9.8KB MIT Web Component for 3D depth-map photo parallax in pure WebGL`

## Post Body

Hey HN,

I extracted the WebGL displacement renderer behind https://malette.app/3d-photo/ into a standalone, zero-dependency, MIT-licensed Web Component (`<depth-parallax-photo>`, ~9.8 KB gzipped) so you can drop interactive 3D depth-map parallax onto any page without pulling in Three.js or a bundler.

Demo & usage: `<depth-parallax-photo src="photo.jpg" depth-src="depth.png" motion="orbit"></depth-parallax-photo>`

A few engineering details that made the visual result hold up across real portraits and landscapes:

1. **Edge-pinning + slight overscan (`uZoom = 1.03`)**: Displacing a tessellated plane (`128x128` grid in `Uint16Array`) based on depth normally pulls the frame borders inward and leaves black slivers at wide angles. Multiplying displacement by a `smoothstep(0.0, 0.055, uv)` border mask pins the edges flush to the viewport while keeping interior subjects free to shift.
2. **Perspective frustum plane fitting**: Instead of eyeballing plane scale, we compute `frustumH = 2 * tan(fov / 2) * camZ` and `frustumW = frustumH * viewAspect` per resize so the image fills the container cleanly across `4:5`, `16:10`, or natural aspect ratios.
3. **Frame-rate independent exponential damping**: Pointer hover/drag, keyboard arrow keys, and mobile gyroscope tilt (`DeviceOrientationEvent` with baseline calibration) ease with `1 - exp(-lambda * dt)` so 60Hz and 120Hz displays feel identical.
4. **Halt RAF offscreen**: An `IntersectionObserver` and `document.visibilitychange` listener pause the render loop whenever the element is scrolled out of view or backgrounded, plus `prefers-reduced-motion: reduce` freezes idle camera motion.
5. **Foreground contour regularization (`setDepthData(..., true)`)**: Raw neural depth maps often show halo tearing along hair/shoulder edges; a 2-pass morphological dilation + separable 3-tap binomial smoothing pushes depth transitions slightly outside subject silhouettes.

If you don't already have a depth map and want to generate one client-side in the browser (plus export looping WebM/PNGs or try 3D portrait relighting), we also run the full interactive tools at:
- https://malette.app/3d-photo/
- https://malette.app/relight/

Curious to hear feedback on the WebGL1/2 compatibility, mobile Safari gyro UX, or whether a raymarched fragment-shader mode would be useful as an alternative to displaced mesh geometry.
