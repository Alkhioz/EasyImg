import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeResizedImageRect,
  hitTestHandle,
  hitTestLayer,
  layerNormalizedToWorld,
  localToWorld,
  worldToLayerNormalized,
  worldToLocal,
} from '../src/domain/Geometry.js';

function approx(actual, expected, eps = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= eps, `Expected ${actual} ≈ ${expected}`);
}

test('worldToLocal and localToWorld are exact inverses under rotation', () => {
  const center = { x: 250, y: 180 };
  const rotation = Math.PI / 3;
  const worldPt = { x: 340, y: 110 };

  const local = worldToLocal(worldPt, center, rotation);
  const back = localToWorld(local, center, rotation);

  approx(back.x, worldPt.x);
  approx(back.y, worldPt.y);
});

test('hitTestLayer and hitTestHandle respect 90-degree rotation', () => {
  const layer = {
    type: 'image',
    x: 100,
    y: 150,
    w: 200,
    h: 50,
    rotation: Math.PI / 2,
  };
  // Center is (200, 175). Rotated 90 deg: width(200) runs vertically from y=75 to y=275,
  // height(50) runs horizontally from x=175 to x=225.
  assert.equal(hitTestLayer({ x: 200, y: 90 }, layer), true);
  assert.equal(hitTestLayer({ x: 110, y: 175 }, layer), false);

  // Local top edge (0, -25) rotated +90 deg around (200, 175) maps to (225, 175)
  assert.equal(hitTestHandle({ x: 225, y: 175 }, layer, 1), 'n');
  // Local rotation handle (0, -49) maps to (249, 175)
  assert.equal(hitTestHandle({ x: 249, y: 175 }, layer, 1), 'rotate');
});

test('computeResizedImageRect keeps opposite anchor pinned even at minSize', () => {
  const orig = { x: 100, y: 100, w: 200, h: 100, rotation: 0 };
  // Drag NW handle way past SE corner (100+200=300, 100+100=200)
  const res = computeResizedImageRect(orig, 'nw', 350, 250, { minSize: 10 });

  assert.equal(res.w, 10);
  assert.equal(res.h, 10);
  approx(res.x + res.w, 300);
  approx(res.y + res.h, 200);
});

test('computeResizedImageRect preserves aspect ratio when preserveAspect is true', () => {
  const orig = { x: 0, y: 0, w: 200, h: 100, rotation: 0 };
  const res = computeResizedImageRect(orig, 'se', 100, 10, { preserveAspect: true });

  approx(res.w / res.h, 2);
  approx(res.x, 0);
  approx(res.y, 0);
});

test('worldToLayerNormalized and layerNormalizedToWorld invert cleanly with rotation and flip', () => {
  const layer = { x: 50, y: 80, w: 300, h: 150, rotation: 0.7, flipH: true, flipV: true };
  const worldPt = { x: 180, y: 140 };

  const norm = worldToLayerNormalized(worldPt, layer, { accountForFlip: true });
  const back = layerNormalizedToWorld(norm, layer, { accountForFlip: true });

  approx(back.x, worldPt.x);
  approx(back.y, worldPt.y);
});
