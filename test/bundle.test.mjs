import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('package has zero runtime dependencies and MIT license', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  const license = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
  assert.match(license, /MIT License/);
});

test('built bundle exports expected API and stays under 15 KB gzipped', async () => {
  const minPath = path.join(ROOT, 'dist', 'depth-parallax-photo.min.js');
  const fullPath = path.join(ROOT, 'dist', 'depth-parallax-photo.js');
  assert.ok(fs.existsSync(minPath), 'dist/depth-parallax-photo.min.js must exist');
  assert.ok(fs.existsSync(fullPath), 'dist/depth-parallax-photo.js must exist');

  const gzSize = zlib.gzipSync(fs.readFileSync(minPath), { level: 9 }).length;
  assert.ok(gzSize < 15 * 1024, `Expected gzip < 15360 B, got ${gzSize} B`);

  const mod = await import('../dist/depth-parallax-photo.min.js');
  assert.equal(typeof mod.DepthParallaxPhotoElement, 'function');
  assert.equal(typeof mod.registerDepthParallaxPhoto, 'function');
  assert.equal(typeof mod.computeCameraPose, 'function');
  assert.equal(typeof mod.ParallaxRenderer, 'function');
  assert.equal(mod.registerDepthParallaxPhoto(), false);
});

test('static hygiene scan finds zero secrets or local user paths', () => {
  const forbidden = [
    /\/Users\/[A-Za-z0-9._-]+/,
    /\/home\/[A-Za-z0-9._-]+/,
    /AKIA[0-9A-Z]{16}/,
    /LTAI[0-9A-Za-z]{12,}/,
    /sk-[A-Za-z0-9]{20,}/,
    /ghp_[A-Za-z0-9]{20,}/,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  ];
  const files = [
    'package.json',
    'LICENSE',
    'README.md',
    'SHOW-HN-DRAFT.md',
    'src/index.js',
    'src/index.d.ts',
    'src/math.js',
    'src/webgl.js',
    'src/depth-parallax-photo.js',
    'dist/depth-parallax-photo.js',
    'dist/depth-parallax-photo.min.js',
    'demo/index.html',
    'demo/demo.js',
    'demo/demo.css',
    'demo/samples.js',
    'scripts/build.mjs',
    'scripts/serve-demo.mjs',
  ];
  for (const rel of files) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    const text = fs.readFileSync(abs, 'utf8');
    for (const pattern of forbidden) {
      assert.doesNotMatch(text, pattern, `Forbidden pattern ${pattern} matched in ${rel}`);
    }
  }
});
