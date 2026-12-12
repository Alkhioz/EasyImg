import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus.js';

test('EventBus delivers payloads and supports unsubscribe disposables', () => {
  const bus = new EventBus();
  const received = [];
  const unsub = bus.on('ping', (p) => received.push(p));

  bus.emit('ping', 1);
  bus.emit('ping', 2);
  unsub();
  bus.emit('ping', 3);

  assert.deepEqual(received, [1, 2]);
});

test('EventBus once() fires only once and handles unsubscribe during emit safely', () => {
  const bus = new EventBus();
  const calls = [];

  bus.once('evt', (v) => calls.push(`once:${v}`));
  let unsubSecond = () => {};
  unsubSecond = bus.on('evt', (v) => {
    calls.push(`second:${v}`);
    unsubSecond();
  });
  bus.on('evt', (v) => calls.push(`third:${v}`));

  bus.emit('evt', 'a');
  bus.emit('evt', 'b');

  assert.deepEqual(calls, ['once:a', 'second:a', 'third:a', 'third:b']);
});

test('EventBus clear() removes targeted or all listeners', () => {
  const bus = new EventBus();
  let count = 0;
  bus.on('a', () => count++);
  bus.on('b', () => count++);

  bus.clear('a');
  bus.emit('a');
  bus.emit('b');
  assert.equal(count, 1);

  bus.clear();
  bus.emit('b');
  assert.equal(count, 1);
});
