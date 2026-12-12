import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus.js';
import { Logger } from '../src/core/Logger.js';
import { Store } from '../src/core/Store.js';
import { CommandManager } from '../src/core/CommandManager.js';
import { LayerFactory } from '../src/domain/LayerFactory.js';
import { ProjectService } from '../src/services/ProjectService.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('ProjectService serialize/deserialize round-trips document and clears history', async () => {
  const eventBus = new EventBus();
  const logger = new Logger({ level: 'silent' });
  const store = new Store();
  const commandManager = new CommandManager({ eventBus });
  const layerFactory = new LayerFactory();
  const storage = createMemoryStorage();

  const mockImg = { naturalWidth: 500, naturalHeight: 400, src: 'data:image/png;base64,IMG' };
  const imageLoader = { loadFromSrc: async () => mockImg };

  const service = new ProjectService({
    store,
    layerFactory,
    commandManager,
    imageLoader,
    eventBus,
    logger,
    storage,
  });

  store.setCanvasSize(1200, 900);
  store.addLayer(layerFactory.createImage(mockImg, { name: 'BG', canvasWidth: 1200, canvasHeight: 900 }));
  store.addLayer(layerFactory.createText('Caption', { canvasWidth: 1200, canvasHeight: 900 }));

  const serialized = service.serialize();
  assert.equal(serialized.version, 1);
  assert.equal(serialized.layers.length, 2);

  // Reset store and push dummy command before deserializing
  store.replaceDocument({ width: 400, height: 400, layers: [] });
  commandManager.execute({ execute() {}, undo() {} });
  assert.equal(commandManager.canUndo(), true);

  await service.deserialize(serialized);
  assert.deepEqual(store.getCanvasSize(), { width: 1200, height: 900 });
  assert.equal(store.getLayers().length, 2);
  assert.equal(store.getLayers()[0].name, 'BG');
  assert.equal(store.getLayers()[1].text, 'Caption');
  assert.equal(commandManager.canUndo(), false);
});

test('ProjectService rejects malformed project schemas', async () => {
  const service = new ProjectService({
    store: new Store(),
    layerFactory: new LayerFactory(),
    commandManager: new CommandManager({ eventBus: new EventBus() }),
    imageLoader: { loadFromSrc: async () => ({}) },
    eventBus: new EventBus(),
    logger: new Logger({ level: 'silent' }),
    storage: createMemoryStorage(),
  });

  await assert.rejects(() => service.deserialize({ version: 99 }), /Unsupported project version/);
  await assert.rejects(() => service.deserialize({ version: 1, width: 'bad' }), /missing required/);
});

test('ProjectService autosave handles QuotaExceededError gracefully', async () => {
  const failingStorage = {
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceededError'); },
    removeItem: () => {},
  };

  const store = new Store();
  const service = new ProjectService({
    store,
    layerFactory: new LayerFactory(),
    commandManager: new CommandManager({ eventBus: new EventBus() }),
    imageLoader: { loadFromSrc: async () => ({}) },
    eventBus: new EventBus(),
    logger: new Logger({ level: 'silent' }),
    storage: failingStorage,
  });

  assert.equal(service.saveAutosaveNow(), false);
  assert.equal(await service.restoreAutosave(), false);
});
