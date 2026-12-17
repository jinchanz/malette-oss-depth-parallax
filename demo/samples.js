function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function drawRadialGlow(ctx, x, y, r0, r1, stops) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

function buildPortraitScene() {
  const w = 640;
  const h = 800;
  const color = makeCanvas(w, h);
  const c = color.getContext('2d');

  // Studio backdrop
  const bg = c.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#101420');
  bg.addColorStop(0.55, '#191f30');
  bg.addColorStop(1, '#090b10');
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);

  drawRadialGlow(c, w * 0.68, h * 0.28, 20, 360, [
    [0, 'rgba(255, 162, 102, 0.55)'],
    [0.45, 'rgba(235, 106, 128, 0.18)'],
    [1, 'rgba(16, 20, 32, 0)'],
  ]);
  drawRadialGlow(c, w * 0.26, h * 0.45, 10, 290, [
    [0, 'rgba(92, 168, 255, 0.34)'],
    [1, 'rgba(16, 20, 32, 0)'],
  ]);

  // Midground studio frame rings
  c.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(w * 0.5, h * 0.42, 220, 0, Math.PI * 2);
  c.stroke();

  // Foreground portrait bust with warm/cool rim lighting
  const bodyGrad = c.createLinearGradient(w * 0.2, h * 0.3, w * 0.8, h);
  bodyGrad.addColorStop(0, '#2a344c');
  bodyGrad.addColorStop(0.5, '#191f2e');
  bodyGrad.addColorStop(1, '#0d1018');
  c.fillStyle = bodyGrad;
  c.beginPath();
  c.moveTo(w * 0.14, h);
  c.quadraticCurveTo(w * 0.2, h * 0.62, w * 0.5, h * 0.59);
  c.quadraticCurveTo(w * 0.8, h * 0.62, w * 0.86, h);
  c.closePath();
  c.fill();

  // Rim highlight on shoulders
  c.strokeStyle = 'rgba(255, 178, 122, 0.72)';
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(w * 0.52, h * 0.595);
  c.quadraticCurveTo(w * 0.79, h * 0.625, w * 0.855, h);
  c.stroke();

  // Neck + head silhouette
  c.fillStyle = '#1b2232';
  c.fillRect(w * 0.44, h * 0.48, w * 0.12, h * 0.14);

  const headGrad = c.createRadialGradient(w * 0.57, h * 0.34, 16, w * 0.49, h * 0.36, 155);
  headGrad.addColorStop(0, '#f3b489');
  headGrad.addColorStop(0.28, '#8d5b68');
  headGrad.addColorStop(0.68, '#283148');
  headGrad.addColorStop(1, '#141926');
  c.fillStyle = headGrad;
  c.beginPath();
  c.ellipse(w * 0.5, h * 0.35, 108, 134, 0, 0, Math.PI * 2);
  c.fill();

  // Subtle specular visor/glasses accent for crisp parallax edge
  c.fillStyle = 'rgba(130, 210, 255, 0.24)';
  c.strokeStyle = 'rgba(255, 224, 194, 0.75)';
  c.lineWidth = 3;
  c.beginPath();
  c.roundRect(w * 0.38, h * 0.31, w * 0.24, 34, 14);
  c.fill();
  c.stroke();

  // Matching depth map (white = near, dark = far)
  const depth = makeCanvas(w, h);
  const d = depth.getContext('2d');
  d.fillStyle = 'rgb(22, 22, 22)';
  d.fillRect(0, 0, w, h);

  // Midground halo ring
  d.strokeStyle = 'rgb(74, 74, 74)';
  d.lineWidth = 18;
  d.beginPath();
  d.arc(w * 0.5, h * 0.42, 220, 0, Math.PI * 2);
  d.stroke();

  // Torso depth
  d.save();
  d.filter = 'blur(8px)';
  const torsoDepth = d.createLinearGradient(0, h * 0.58, 0, h);
  torsoDepth.addColorStop(0, 'rgb(168, 168, 168)');
  torsoDepth.addColorStop(1, 'rgb(218, 218, 218)');
  d.fillStyle = torsoDepth;
  d.beginPath();
  d.moveTo(w * 0.14, h);
  d.quadraticCurveTo(w * 0.2, h * 0.62, w * 0.5, h * 0.59);
  d.quadraticCurveTo(w * 0.8, h * 0.62, w * 0.86, h);
  d.closePath();
  d.fill();

  // Head depth sphere
  const headDepth = d.createRadialGradient(w * 0.5, h * 0.35, 12, w * 0.5, h * 0.35, 136);
  headDepth.addColorStop(0, 'rgb(250, 250, 250)');
  headDepth.addColorStop(0.65, 'rgb(208, 208, 208)');
  headDepth.addColorStop(1, 'rgb(142, 142, 142)');
  d.fillStyle = headDepth;
  d.beginPath();
  d.ellipse(w * 0.5, h * 0.35, 108, 134, 0, 0, Math.PI * 2);
  d.fill();
  d.restore();

  return {
    id: 'portrait',
    label: 'Studio Rim Portrait',
    aspect: '4:5',
    src: color.toDataURL('image/png'),
    depthSrc: depth.toDataURL('image/png'),
  };
}

function buildAlpineScene() {
  const w = 800;
  const h = 640;
  const color = makeCanvas(w, h);
  const c = color.getContext('2d');
  const depth = makeCanvas(w, h);
  const d = depth.getContext('2d');

  // Sky
  const sky = c.createLinearGradient(0, 0, 0, h * 0.72);
  sky.addColorStop(0, '#0d152b');
  sky.addColorStop(0.55, '#2a3759');
  sky.addColorStop(1, '#e88b5a');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);

  d.fillStyle = 'rgb(16, 16, 16)';
  d.fillRect(0, 0, w, h);

  // Horizon sun
  drawRadialGlow(c, w * 0.62, h * 0.44, 14, 210, [
    [0, 'rgba(255, 240, 198, 0.96)'],
    [0.25, 'rgba(255, 180, 110, 0.52)'],
    [1, 'rgba(255, 120, 80, 0)'],
  ]);

  const drawRidge = (points, fillStyle, depthByte, blurPx = 0) => {
    c.fillStyle = fillStyle;
    c.beginPath();
    c.moveTo(0, h);
    for (const [px, py] of points) c.lineTo(px * w, py * h);
    c.lineTo(w, h);
    c.closePath();
    c.fill();

    d.save();
    if (blurPx > 0) d.filter = `blur(${blurPx}px)`;
    d.fillStyle = `rgb(${depthByte}, ${depthByte}, ${depthByte})`;
    d.beginPath();
    d.moveTo(0, h);
    for (const [px, py] of points) d.lineTo(px * w, py * h);
    d.lineTo(w, h);
    d.closePath();
    d.fill();
    d.restore();
  };

  drawRidge(
    [[0, 0.54], [0.18, 0.41], [0.37, 0.49], [0.56, 0.36], [0.78, 0.47], [1, 0.39]],
    '#3e4568',
    64,
    4,
  );
  drawRidge(
    [[0, 0.66], [0.22, 0.51], [0.43, 0.61], [0.68, 0.48], [0.88, 0.58], [1, 0.54]],
    '#242a44',
    126,
    5,
  );
  drawRidge(
    [[0, 0.78], [0.16, 0.65], [0.39, 0.73], [0.61, 0.62], [0.82, 0.71], [1, 0.66]],
    '#15192a',
    184,
    5,
  );
  drawRidge(
    [[0, 0.89], [0.12, 0.79], [0.28, 0.85], [0.49, 0.76], [0.74, 0.84], [1, 0.78]],
    '#090b12',
    242,
    4,
  );

  return {
    id: 'alpine',
    label: 'Alpine Horizon Layers',
    aspect: '5:4',
    src: color.toDataURL('image/png'),
    depthSrc: depth.toDataURL('image/png'),
  };
}

function buildAtriumScene() {
  const w = 640;
  const h = 800;
  const color = makeCanvas(w, h);
  const c = color.getContext('2d');
  const depth = makeCanvas(w, h);
  const d = depth.getContext('2d');

  c.fillStyle = '#090b10';
  c.fillRect(0, 0, w, h);
  d.fillStyle = 'rgb(28, 28, 28)';
  d.fillRect(0, 0, w, h);

  // Luminous core
  drawRadialGlow(c, w * 0.5, h * 0.48, 12, 240, [
    [0, 'rgba(134, 224, 255, 0.92)'],
    [0.35, 'rgba(92, 130, 255, 0.45)'],
    [1, 'rgba(9, 11, 16, 0)'],
  ]);

  const layers = [
    { scale: 0.94, color: '#1b2030', stroke: '#6aa9ff', depth: 240 },
    { scale: 0.76, color: '#161b29', stroke: '#7ec8ff', depth: 190 },
    { scale: 0.58, color: '#121724', stroke: '#9ce0ff', depth: 140 },
    { scale: 0.4, color: '#0d111c', stroke: '#d6f5ff', depth: 90 },
  ];

  // Draw outer-to-inner portals cleanly using evenodd cutout frames
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    const nextScale = layers[i + 1]?.scale ?? 0.23;
    const outerW = w * l.scale;
    const outerH = h * l.scale;
    const innerW = w * nextScale;
    const innerH = h * nextScale;

    c.fillStyle = l.color;
    c.beginPath();
    c.roundRect((w - outerW) * 0.5, (h - outerH) * 0.5, outerW, outerH, 28);
    c.roundRect((w - innerW) * 0.5, (h - innerH) * 0.5, innerW, innerH, 22);
    c.fill('evenodd');

    c.strokeStyle = l.stroke;
    c.lineWidth = 2.5;
    c.beginPath();
    c.roundRect((w - innerW) * 0.5, (h - innerH) * 0.5, innerW, innerH, 22);
    c.stroke();

    d.save();
    d.filter = 'blur(4px)';
    d.fillStyle = `rgb(${l.depth}, ${l.depth}, ${l.depth})`;
    d.beginPath();
    d.roundRect((w - outerW) * 0.5, (h - outerH) * 0.5, outerW, outerH, 28);
    d.roundRect((w - innerW) * 0.5, (h - innerH) * 0.5, innerW, innerH, 22);
    d.fill('evenodd');
    d.restore();
  }

  return {
    id: 'atrium',
    label: 'Luminous Depth Tunnel',
    aspect: '4:5',
    src: color.toDataURL('image/png'),
    depthSrc: depth.toDataURL('image/png'),
  };
}

export function createOfflineSamples() {
  return [buildPortraitScene(), buildAlpineScene(), buildAtriumScene()];
}
