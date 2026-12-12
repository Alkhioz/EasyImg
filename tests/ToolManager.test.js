import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus.js';
import { Store } from '../src/core/Store.js';
import { CommandManager } from '../src/core/CommandManager.js';
import { LayerFactory } from '../src/domain/LayerFactory.js';
import { AddLayerCommand } from '../src/domain/commands/index.js';
import { ToolManager } from '../src/tools/ToolManager.js';
import { SelectTool } from '../src/tools/SelectTool.js';
import { CropTool } from '../src/tools/CropTool.js';
import { PenTool } from '../src/tools/PenTool.js';
import { TextTool } from '../src/tools/TextTool.js';

function createHarness() {
  const eventBus = new EventBus();
  const store = new Store();
  const commandManager = new CommandManager({ eventBus });
  const layerFactory = new LayerFactory();
  const toolManager = new ToolManager({ store, eventBus });
  const switchTool = (id) => toolManager.setTool(id);

  toolManager
    .register(new SelectTool({ store, commandManager, eventBus }))
    .register(new CropTool({ store, commandManager, eventBus, switchTool }))
    .register(new PenTool({ store, commandManager, eventBus, switchTool }))
    .register(new TextTool({ store, layerFactory, commandManager, switchTool }));

  const mockImg = { naturalWidth: 400, naturalHeight: 200, src: 'data:image/png;base64,AAA' };
  const imageLayer = layerFactory.createImage(mockImg, { canvasWidth: 800, canvasHeight: 600 });
  commandManager.execute(new AddLayerCommand(store, imageLayer));

  return { eventBus, store, commandManager, layerFactory, toolManager, imageLayer };
}

test('SelectTool drag creates a single undoable Move command', () => {
  const { store, commandManager, toolManager, imageLayer } = createHarness();
  const origX = imageLayer.x;
  const origY = imageLayer.y;

  toolManager.onPointerDown({ x: origX + 20, y: origY + 20 }, {});
  toolManager.onPointerMove({ x: origX + 70, y: origY + 50 }, {});
  toolManager.onPointerUp({ x: origX + 70, y: origY + 50 }, {});

  assert.equal(imageLayer.x, origX + 50);
  assert.equal(imageLayer.y, origY + 30);

  commandManager.undo();
  assert.equal(imageLayer.x, origX);
  assert.equal(imageLayer.y, origY);
  assert.equal(store.getSelectedId(), imageLayer.id);
});

test('CropTool merges nested crops and resets to SelectTool', () => {
  const { store, commandManager, toolManager, imageLayer } = createHarness();
  // First crop: left half (0..0.5, 0..1)
  toolManager.setTool('crop');
  toolManager.onPointerDown({ x: imageLayer.x, y: imageLayer.y });
  toolManager.onPointerMove({ x: imageLayer.x + imageLayer.w * 0.5, y: imageLayer.y + imageLayer.h });
  toolManager.onPointerUp();
  toolManager.onKeyDown({ key: 'Enter' });

  assert.equal(store.getActiveTool(), 'select');
  assert.deepEqual(imageLayer.crop, { x: 0, y: 0, w: 0.5, h: 1 });

  // Second crop: right half of visible image => 0.25..0.5 in source image
  toolManager.setTool('crop');
  toolManager.onPointerDown({ x: imageLayer.x + imageLayer.w * 0.5, y: imageLayer.y });
  toolManager.onPointerMove({ x: imageLayer.x + imageLayer.w, y: imageLayer.y + imageLayer.h });
  toolManager.onPointerUp();
  toolManager.onDoubleClick();

  assert.equal(imageLayer.crop.x, 0.25);
  assert.equal(imageLayer.crop.w, 0.25);

  commandManager.undo();
  assert.deepEqual(imageLayer.crop, { x: 0, y: 0, w: 0.5, h: 1 });
});

test('PenTool creates Bezier mask, supports right-click pop, and applies on Enter', () => {
  const { store, commandManager, toolManager, imageLayer } = createHarness();
  toolManager.setTool('pen');
  const pen = toolManager.getTool('pen');

  // Point 1 with Bezier handle drag
  toolManager.onPointerDown({ x: imageLayer.x + 20, y: imageLayer.y + 20 });
  toolManager.onPointerMove({ x: imageLayer.x + 50, y: imageLayer.y + 20 });
  toolManager.onPointerUp();

  // Point 2, Point 3, and extra Point 4 popped by right click
  toolManager.onPointerDown({ x: imageLayer.x + 150, y: imageLayer.y + 20 });
  toolManager.onPointerUp();
  toolManager.onPointerDown({ x: imageLayer.x + 100, y: imageLayer.y + 120 });
  toolManager.onPointerUp();
  toolManager.onPointerDown({ x: imageLayer.x + 60, y: imageLayer.y + 100 });
  toolManager.onPointerUp();

  assert.equal(pen.getPoints().length, 4);
  toolManager.onContextMenu();
  assert.equal(pen.getPoints().length, 3);
  assert.ok(pen.getPoints()[0].cp2x !== undefined);

  toolManager.onKeyDown({ key: 'Enter' });
  assert.equal(store.getActiveTool(), 'select');
  assert.equal(imageLayer.mask.length, 3);

  commandManager.undo();
  assert.equal(imageLayer.mask, null);
});

test('TextTool adds a TextLayer and returns immediately to SelectTool', () => {
  const { store, toolManager } = createHarness();
  toolManager.setTool('text');

  assert.equal(store.getActiveTool(), 'select');
  assert.equal(store.getLayers().length, 2);
  assert.equal(store.getSelectedLayer().type, 'text');
});
