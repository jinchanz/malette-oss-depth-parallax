import '../src/index.js';
import { createOfflineSamples } from './samples.js';

const viewer = document.getElementById('viewer');
const sceneGroup = document.getElementById('scene-buttons');
const motionButtons = [...document.querySelectorAll('[data-motion]')];
const aspectButtons = [...document.querySelectorAll('[data-aspect]')];
const strengthInput = document.getElementById('strength-input');
const strengthOutput = document.getElementById('strength-output');
const statusRenderer = document.getElementById('status-renderer');
const statusDims = document.getElementById('status-dims');
const inspectorToggle = document.getElementById('toggle-depth');
const inspectorPanel = document.getElementById('depth-inspector');
const inspectorImg = document.getElementById('depth-preview-img');
const inspectorNote = document.getElementById('depth-preview-note');
const resetBtn = document.getElementById('reset-pose');
const gyroBtn = document.getElementById('toggle-gyro');
const colorInput = document.getElementById('upload-color');
const depthInput = document.getElementById('upload-depth');
const snippetPre = document.getElementById('snippet');
const copyBtn = document.getElementById('copy-snippet');

const samples = createOfflineSamples();
let activeSceneId = samples[0].id;
let customColorUrl = '';
let customDepthUrl = '';

function updateSnippet() {
  const srcLabel = customColorUrl ? './your-photo.jpg' : `./assets/${activeSceneId}.jpg`;
  const depthLabel = customDepthUrl || !customColorUrl ? `./assets/${activeSceneId}-depth.png` : '';
  const attrs = [
    `src="${srcLabel}"`,
    depthLabel ? `depth-src="${depthLabel}"` : '',
    `motion="${viewer.motion}"`,
    `strength="${viewer.strength.toFixed(2)}"`,
    `aspect="${viewer.aspect}"`,
    viewer.gyro ? 'gyro' : '',
  ].filter(Boolean);
  snippetPre.textContent = `<depth-parallax-photo\n  ${attrs.join('\n  ')}\n></depth-parallax-photo>`;
}

function setPressed(buttons, activeVal, attr) {
  for (const btn of buttons) {
    btn.setAttribute('aria-pressed', String(btn.dataset[attr] === activeVal));
  }
}

function applySample(sample) {
  activeSceneId = sample.id;
  if (customColorUrl) {
    URL.revokeObjectURL(customColorUrl);
    customColorUrl = '';
  }
  if (customDepthUrl) {
    URL.revokeObjectURL(customDepthUrl);
    customDepthUrl = '';
  }
  viewer.setAttribute('aspect', sample.aspect);
  viewer.setAttribute('depth-src', sample.depthSrc);
  viewer.setAttribute('src', sample.src);
  inspectorImg.src = sample.depthSrc;
  inspectorNote.textContent = `Active depth map: ${sample.label} (white = near, dark = far).`;
  setPressed([...sceneGroup.querySelectorAll('button')], sample.id, 'sample');
  setPressed(aspectButtons, sample.aspect, 'aspect');
  updateSnippet();
}

for (const sample of samples) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.sample = sample.id;
  btn.textContent = sample.label;
  btn.setAttribute('aria-pressed', String(sample.id === samples[0].id));
  btn.addEventListener('click', () => applySample(sample));
  sceneGroup.append(btn);
}

motionButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.motion;
    viewer.motion = mode;
    setPressed(motionButtons, mode, 'motion');
    updateSnippet();
  });
});

aspectButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const aspect = btn.dataset.aspect;
    viewer.aspect = aspect;
    setPressed(aspectButtons, aspect, 'aspect');
    updateSnippet();
  });
});

strengthInput.addEventListener('input', () => {
  const val = Number(strengthInput.value) / 100;
  viewer.strength = val;
  strengthOutput.value = `${strengthInput.value}%`;
  updateSnippet();
});

inspectorToggle.addEventListener('click', () => {
  const open = inspectorPanel.hidden;
  inspectorPanel.hidden = !open;
  inspectorToggle.setAttribute('aria-pressed', String(open));
});

resetBtn.addEventListener('click', () => {
  viewer.resetPose();
});

gyroBtn.addEventListener('click', async () => {
  if (viewer.gyro) {
    viewer.gyro = false;
    gyroBtn.setAttribute('aria-pressed', 'false');
  } else {
    const status = await viewer.requestGyroPermission();
    gyroBtn.setAttribute('aria-pressed', String(status === 'granted'));
  }
  updateSnippet();
});

colorInput.addEventListener('change', () => {
  const file = colorInput.files?.[0];
  if (!file) return;
  if (customColorUrl) URL.revokeObjectURL(customColorUrl);
  customColorUrl = URL.createObjectURL(file);
  if (!customDepthUrl) {
    viewer.removeAttribute('depth-src');
    inspectorImg.removeAttribute('src');
    inspectorNote.textContent = 'Using built-in smooth dome depth fallback. Upload a depth map or generate one at malette.app/3d-photo/.';
  }
  viewer.setAttribute('aspect', 'auto');
  viewer.setAttribute('src', customColorUrl);
  setPressed([...sceneGroup.querySelectorAll('button')], '', 'sample');
  updateSnippet();
  colorInput.value = '';
});

depthInput.addEventListener('change', () => {
  const file = depthInput.files?.[0];
  if (!file) return;
  if (customDepthUrl) URL.revokeObjectURL(customDepthUrl);
  customDepthUrl = URL.createObjectURL(file);
  viewer.setAttribute('depth-src', customDepthUrl);
  inspectorImg.src = customDepthUrl;
  inspectorNote.textContent = `Custom depth map loaded (${file.name}).`;
  updateSnippet();
  depthInput.value = '';
});

copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(snippetPre.textContent || '');
    copyBtn.textContent = 'Copied';
    setTimeout(() => {
      copyBtn.textContent = 'Copy HTML';
    }, 1500);
  } catch {
    copyBtn.textContent = 'Select text above';
  }
});

viewer.addEventListener('depth-parallax-ready', (ev) => {
  const detail = ev.detail || {};
  statusRenderer.textContent = `renderer: ${detail.renderer || 'unknown'}`;
  statusDims.textContent = `${detail.width || 0}x${detail.height || 0} · ${detail.hasDepthMap ? 'depth-map' : 'dome-fallback'}`;
});

applySample(samples[0]);
