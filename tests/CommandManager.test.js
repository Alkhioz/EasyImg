import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus.js';
import { Store } from '../src/core/Store.js';
import { CommandManager } from '../src/core/CommandManager.js';
import { LayerFactory } from '../src/domain/LayerFactory.js';
import {
  AddLayerCommand,
  BatchCommand,
  UpdateLayerCommand,
} from '../src/domain/commands/index.js';

test('CommandManager execute, undo, redo, and redo-branch truncation', () => {
  const bus = new EventBus();
  const store = new Store();
  const cm = new CommandManager({ eventBus: bus });
  const factory = new LayerFactory();

  const l1 = factory.createText('One');
  const l2 = factory.createText('Two');

  cm.execute(new AddLayerCommand(store, l1));
  cm.execute(new AddLayerCommand(store, l2));
  assert.equal(store.getLayers().length, 2);

  cm.undo();
  assert.equal(store.getLayers().length, 1);
  assert.equal(cm.canRedo(), true);

  // Executing a new command discards the redo branch
  const l3 = factory.createText('Three');
  cm.execute(new AddLayerCommand(store, l3));
  assert.equal(cm.canRedo(), false);
  assert.deepEqual(store.getLayers().map((l) => l.text), ['One', 'Three']);

  cm.undo();
  cm.redo();
  assert.deepEqual(store.getLayers().map((l) => l.text), ['One', 'Three']);
});

test('CommandManager enforces maxDepth bound', () => {
  const bus = new EventBus();
  const cm = new CommandManager({ eventBus: bus, maxDepth: 3 });
  let counter = 0;

  for (let i = 0; i < 5; i++) {
    cm.execute({
      execute() { counter++; },
      undo() { counter--; },
    });
  }

  assert.equal(counter, 5);
  assert.equal(cm.getStackInfo().depth, 3);

  let undos = 0;
  while (cm.undo()) undos++;
  assert.equal(undos, 3);
  assert.equal(counter, 2);
});

test('UpdateLayerCommand undoes target layer even after selection changes (regression)', () => {
  const bus = new EventBus();
  const store = new Store();
  const cm = new CommandManager({ eventBus: bus });
  const factory = new LayerFactory();

  const layerA = factory.createText('A', { x: 100, y: 100 });
  const layerB = factory.createText('B', { x: 300, y: 300 });
  cm.execute(new AddLayerCommand(store, layerA));
  cm.execute(new AddLayerCommand(store, layerB));

  // Mutate layerA while selected, then switch selection to layerB (or null)
  store.setSelection(layerA.id);
  cm.execute(UpdateLayerCommand.fromLayer(store, layerA.id, { x: 250 }));
  store.setSelection(layerB.id);

  assert.equal(layerA.x, 250);
  cm.undo();
  assert.equal(layerA.x, 100);
  assert.equal(layerB.x, 300);
});

test('BatchCommand executes in forward order and undoes in reverse order', () => {
  const bus = new EventBus();
  const cm = new CommandManager({ eventBus: bus });
  const log = [];

  const batch = new BatchCommand([
    { execute: () => log.push('e1'), undo: () => log.push('u1') },
    { execute: () => log.push('e2'), undo: () => log.push('u2') },
  ]);

  cm.execute(batch);
  cm.undo();
  assert.deepEqual(log, ['e1', 'e2', 'u2', 'u1']);
});
