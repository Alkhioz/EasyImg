import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/core/Store.js';
import { LayerFactory } from '../src/domain/LayerFactory.js';
import { CANVAS_LIMITS, ZOOM_LIMITS } from '../src/config/constants.js';

test('Store clamps canvas dimensions and zoom within configured bounds', () => {
  const store = new Store();
  store.setCanvasSize(10, 99999);
  assert.deepEqual(store.getCanvasSize(), {
    width: CANVAS_LIMITS.minWidth,
    height: CANVAS_LIMITS.maxHeight,
  });

  store.setZoom(0.001);
  assert.equal(store.getZoom(), ZOOM_LIMITS.min);

  store.setZoom(100);
  assert.equal(store.getZoom(), ZOOM_LIMITS.max);
});

test('Store manages layers, selection, and granular channel notifications', () => {
  const store = new Store();
  const factory = new LayerFactory();
  const events = [];

  store.subscribe('layers', (_s, m) => events.push(`layers:${m.action}`));
  store.subscribe('selection', (_s, m) => events.push(`selection:${m.action}`));
  store.subscribe('canvas', (_s, m) => events.push(`canvas:${m.action}`));

  const t1 = factory.createText('Top');
  const t2 = factory.createText('Bottom');

  store.addLayer(t1);
  store.addLayer(t2);
  store.setSelection(t2.id);
  store.reorderLayers([t2.id, t1.id]);

  assert.deepEqual(store.getLayers().map((l) => l.id), [t2.id, t1.id]);
  assert.equal(store.getSelectedId(), t2.id);

  // Removing selected layer clears selection and notifies both channels
  store.removeLayer(t2.id);
  assert.equal(store.getSelectedId(), null);

  assert.deepEqual(events, [
    'layers:addLayer',
    'layers:addLayer',
    'selection:setSelection',
    'layers:reorderLayers',
    'layers:removeLayer',
    'selection:removeLayer',
  ]);
});

test('Store replaceDocument resets document state and selects top layer', () => {
  const store = new Store();
  const factory = new LayerFactory();
  const t1 = factory.createText('Hello');

  store.replaceDocument({ width: 1024, height: 768, layers: [t1] });
  assert.deepEqual(store.getCanvasSize(), { width: 1024, height: 768 });
  assert.equal(store.getLayers().length, 1);
  assert.equal(store.getSelectedId(), t1.id);
});
