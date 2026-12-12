import { EVENTS, LAYER_LIMITS } from '../config/constants.js';
import {
  computeResizedImageRect,
  getLayerBounds,
  hitTestHandle,
  hitTestLayer,
} from '../domain/Geometry.js';
import { UpdateLayerCommand } from '../domain/commands/index.js';
import { BaseTool } from './BaseTool.js';

const ROTATION_SNAP_RAD = Math.PI / 12; // 15 degrees

export class SelectTool extends BaseTool {
  #store;
  #commandManager;
  #eventBus;

  #isDragging = false;
  #dragStart = null;
  #resizeHandle = null;
  #targetLayerId = null;
  #origSnapshot = null;

  constructor({ store, commandManager, eventBus }) {
    super('select', 'Select');
    this.#store = store;
    this.#commandManager = commandManager;
    this.#eventBus = eventBus;
  }

  onDeactivate() {
    this.#resetDrag();
  }

  onPointerDown(pt, _event, { measureCtx = null } = {}) {
    const selected = this.#store.getSelectedLayer();
    const zoom = this.#store.getZoom();

    if (selected && selected.visible) {
      const handle = hitTestHandle(pt, selected, zoom, measureCtx);
      if (handle) {
        this.#beginDrag(selected, pt, handle);
        return;
      }
    }

    const layers = this.#store.getLayers();
    for (let i = layers.length - 1; i >= 0; i--) {
      const candidate = layers[i];
      if (candidate.visible && hitTestLayer(pt, candidate, measureCtx)) {
        this.#store.setSelection(candidate.id);
        this.#beginDrag(candidate, pt, null);
        return;
      }
    }

    this.#store.setSelection(null);
  }

  onPointerMove(pt, event) {
    if (!this.#isDragging || !this.#origSnapshot || this.#targetLayerId === null) {
      return;
    }

    const layer = this.#store.getLayerById(this.#targetLayerId);
    if (!layer) return;

    const dx = pt.x - this.#dragStart.x;
    const dy = pt.y - this.#dragStart.y;
    const orig = this.#origSnapshot;

    if (!this.#resizeHandle) {
      this.#store.updateLayer(layer.id, {
        x: orig.x + dx,
        y: orig.y + dy,
      });
      return;
    }

    if (this.#resizeHandle === 'rotate') {
      const pivotX = layer.type === 'image' ? orig.x + orig.w / 2 : orig.x;
      const pivotY = layer.type === 'image' ? orig.y + orig.h / 2 : orig.y;
      let angle = Math.atan2(pt.y - pivotY, pt.x - pivotX) + Math.PI / 2;
      if (event?.shiftKey) {
        angle = Math.round(angle / ROTATION_SNAP_RAD) * ROTATION_SNAP_RAD;
      }
      this.#store.updateLayer(layer.id, { rotation: angle });
      return;
    }

    if (layer.type === 'text') {
      const nextSize = Math.max(LAYER_LIMITS.minTextSize, (orig.fontSize || 48) - dy * 0.5);
      this.#store.updateLayer(layer.id, { fontSize: nextSize });
      return;
    }

    const nextRect = computeResizedImageRect(orig, this.#resizeHandle, dx, dy, {
      preserveAspect: Boolean(event?.shiftKey),
      minSize: LAYER_LIMITS.minSize,
    });
    this.#store.updateLayer(layer.id, nextRect);
  }

  onPointerUp() {
    if (this.#isDragging && this.#origSnapshot && this.#targetLayerId !== null) {
      const layer = this.#store.getLayerById(this.#targetLayerId);
      if (layer) {
        const keys = layer.type === 'text'
          ? ['x', 'y', 'rotation', 'fontSize']
          : ['x', 'y', 'w', 'h', 'rotation'];

        const before = {};
        const after = {};
        let changed = false;

        for (const k of keys) {
          if (layer[k] !== this.#origSnapshot[k]) {
            before[k] = this.#origSnapshot[k];
            after[k] = layer[k];
            changed = true;
          }
        }

        if (changed) {
          const actionLabel = this.#resizeHandle === 'rotate'
            ? `Rotate ${layer.name}`
            : this.#resizeHandle
              ? `Resize ${layer.name}`
              : `Move ${layer.name}`;

          this.#commandManager.pushExecuted(
            new UpdateLayerCommand(this.#store, layer.id, before, after, actionLabel)
          );
        }
      }
    }

    this.#resetDrag();
  }

  onDoubleClick(pt, _event, { measureCtx = null } = {}) {
    const layer = this.#store.getSelectedLayer();
    if (layer && layer.type === 'text' && hitTestLayer(pt, layer, measureCtx)) {
      this.#eventBus.emit(EVENTS.TEXT_EDIT_REQUESTED, { layerId: layer.id });
    }
  }

  getCursor(pt, { measureCtx = null } = {}) {
    if (this.#isDragging) {
      if (this.#resizeHandle === 'rotate') return 'crosshair';
      if (this.#resizeHandle) return `${this.#resizeHandle}-resize`;
      return 'grabbing';
    }

    const selected = this.#store.getSelectedLayer();
    if (selected && selected.visible) {
      const handle = hitTestHandle(pt, selected, this.#store.getZoom(), measureCtx);
      if (handle === 'rotate') return 'crosshair';
      if (handle) return `${handle}-resize`;
      if (hitTestLayer(pt, selected, measureCtx)) return 'move';
    }
    return 'default';
  }

  renderOverlay(octx, { store, measureCtx, drawSelectionBox }) {
    const layer = store.getSelectedLayer();
    if (!layer) return;
    // Keep bounds valid even if hidden? Still show selection outline so user sees selected layer
    void getLayerBounds(layer, measureCtx);
    drawSelectionBox(octx, layer, store.getZoom(), measureCtx);
  }

  #beginDrag(layer, pt, handle) {
    const keys = layer.type === 'text'
      ? ['x', 'y', 'rotation', 'fontSize']
      : ['x', 'y', 'w', 'h', 'rotation'];
    this.#isDragging = true;
    this.#dragStart = { x: pt.x, y: pt.y };
    this.#resizeHandle = handle;
    this.#targetLayerId = layer.id;
    this.#origSnapshot = layer.snapshot(keys);
  }

  #resetDrag() {
    this.#isDragging = false;
    this.#dragStart = null;
    this.#resizeHandle = null;
    this.#targetLayerId = null;
    this.#origSnapshot = null;
  }
}
