import test from 'node:test';
import assert from 'node:assert/strict';
import { LayerFactory } from '../src/domain/LayerFactory.js';

const mockImg = { naturalWidth: 1600, naturalHeight: 800, src: 'data:image/png;base64,AAA' };

test('LayerFactory creates proportional ImageLayer and TextLayer defaults', () => {
  const factory = new LayerFactory();
  const imgLayer = factory.createImage(mockImg, {
    name: 'Hero',
    canvasWidth: 800,
    canvasHeight: 600,
  });

  assert.equal(imgLayer.type, 'image');
  assert.equal(imgLayer.w, 640); // 800 * 0.8
  assert.equal(imgLayer.h, 320); // 2:1 aspect preserved
  assert.equal(imgLayer.x, 80);
  assert.equal(imgLayer.y, 140);

  const textLayer = factory.createText('Meme', { canvasWidth: 800, canvasHeight: 600 });
  assert.equal(textLayer.type, 'text');
  assert.equal(textLayer.x, 400);
  assert.equal(textLayer.y, 300);
  assert.equal(textLayer.fontFamily, 'Impact');
});

test('LayerFactory.clone performs deep copy of crop and mask without shared references', () => {
  const factory = new LayerFactory();
  const orig = factory.createImage(mockImg, { canvasWidth: 800, canvasHeight: 600 });
  orig.applyPatch({
    crop: { x: 0.1, y: 0.2, w: 0.5, h: 0.5 },
    mask: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 1 }],
  });

  const copy = factory.clone(orig, { offset: 25 });
  assert.notEqual(copy.id, orig.id);
  assert.equal(copy.x, orig.x + 25);
  assert.equal(copy.y, orig.y + 25);

  copy.crop.x = 0.9;
  copy.mask[0].x = 0.8;

  assert.equal(orig.crop.x, 0.1);
  assert.equal(orig.mask[0].x, 0);
});

test('LayerFactory.fromJSON rehydrates layers and syncs ID counter', async () => {
  const factory = new LayerFactory();
  const rawImg = {
    id: 42,
    type: 'image',
    name: 'Imported',
    visible: true,
    src: 'data:image/png;base64,XYZ',
    x: 10,
    y: 20,
    w: 200,
    h: 100,
    rotation: 0.5,
    opacity: 0.8,
    flipH: true,
    flipV: false,
    crop: { x: 0, y: 0, w: 0.5, h: 0.5 },
    mask: null,
  };

  const hydrated = await factory.fromJSON(rawImg, async () => mockImg);
  assert.equal(hydrated.id, 42);
  assert.equal(hydrated.flipH, true);
  assert.deepEqual(hydrated.crop, { x: 0, y: 0, w: 0.5, h: 0.5 });

  const next = factory.createText('After');
  assert.ok(next.id > 42);
});
