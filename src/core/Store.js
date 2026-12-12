import { CANVAS_LIMITS, ZOOM_LIMITS } from '../config/constants.js';

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Observable centralized state container with granular subscription channels.
 */
export class Store {
  #state;
  #channels = new Map([
    ['layers', new Set()],
    ['selection', new Set()],
    ['canvas', new Set()],
    ['viewport', new Set()],
    ['tool', new Set()],
    ['any', new Set()],
  ]);

  constructor(initialState = {}) {
    const doc = initialState.document || {};
    this.#state = {
      document: {
        width: clamp(
          Math.round(doc.width ?? CANVAS_LIMITS.defaultWidth),
          CANVAS_LIMITS.minWidth,
          CANVAS_LIMITS.maxWidth
        ),
        height: clamp(
          Math.round(doc.height ?? CANVAS_LIMITS.defaultHeight),
          CANVAS_LIMITS.minHeight,
          CANVAS_LIMITS.maxHeight
        ),
        layers: Array.isArray(doc.layers) ? [...doc.layers] : [],
      },
      selection: {
        layerId: initialState.selection?.layerId ?? null,
      },
      viewport: {
        zoom: clamp(initialState.viewport?.zoom ?? 1, ZOOM_LIMITS.min, ZOOM_LIMITS.max),
      },
      ui: {
        activeTool: initialState.ui?.activeTool ?? 'select',
      },
    };
  }

  /**
   * Subscribes to a state channel ('layers' | 'selection' | 'canvas' | 'viewport' | 'tool' | 'any').
   * @param {string} channel
   * @param {(state: any, meta?: any) => void} listener
   * @returns {() => void}
   */
  subscribe(channel, listener) {
    const set = this.#channels.get(channel);
    if (!set) {
      throw new Error(`Unknown Store channel "${channel}"`);
    }
    set.add(listener);
    return () => set.delete(listener);
  }

  getState() {
    return this.#state;
  }

  getDocument() {
    return this.#state.document;
  }

  getLayers() {
    return this.#state.document.layers;
  }

  getLayerById(id) {
    if (id === null || id === undefined) return null;
    return this.#state.document.layers.find((l) => l.id === id) || null;
  }

  getSelectedId() {
    return this.#state.selection.layerId;
  }

  getSelectedLayer() {
    return this.getLayerById(this.#state.selection.layerId);
  }

  getCanvasSize() {
    return {
      width: this.#state.document.width,
      height: this.#state.document.height,
    };
  }

  getZoom() {
    return this.#state.viewport.zoom;
  }

  getActiveTool() {
    return this.#state.ui.activeTool;
  }

  addLayer(layer, index = this.#state.document.layers.length) {
    const insertAt = clamp(index, 0, this.#state.document.layers.length);
    this.#state.document.layers.splice(insertAt, 0, layer);
    this.#notify(['layers'], { action: 'addLayer', layerId: layer.id });
  }

  removeLayer(id) {
    const idx = this.#state.document.layers.findIndex((l) => l.id === id);
    if (idx === -1) return null;
    const [removed] = this.#state.document.layers.splice(idx, 1);
    const channels = ['layers'];
    if (this.#state.selection.layerId === id) {
      this.#state.selection.layerId = null;
      channels.push('selection');
    }
    this.#notify(channels, { action: 'removeLayer', layerId: id, index: idx });
    return { layer: removed, index: idx };
  }

  updateLayer(id, patch) {
    const layer = this.getLayerById(id);
    if (!layer || !patch || typeof patch !== 'object') return false;
    layer.applyPatch(patch);
    this.#notify(['layers'], { action: 'updateLayer', layerId: id, patch });
    return true;
  }

  reorderLayers(orderedIds) {
    const rank = new Map(orderedIds.map((id, idx) => [id, idx]));
    this.#state.document.layers.sort((a, b) => {
      const ra = rank.has(a.id) ? rank.get(a.id) : Number.MAX_SAFE_INTEGER;
      const rb = rank.has(b.id) ? rank.get(b.id) : Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
    this.#notify(['layers'], { action: 'reorderLayers', orderedIds });
  }

  setCanvasSize(width, height) {
    const nextW = clamp(Math.round(Number(width) || CANVAS_LIMITS.defaultWidth), CANVAS_LIMITS.minWidth, CANVAS_LIMITS.maxWidth);
    const nextH = clamp(Math.round(Number(height) || CANVAS_LIMITS.defaultHeight), CANVAS_LIMITS.minHeight, CANVAS_LIMITS.maxHeight);
    if (this.#state.document.width === nextW && this.#state.document.height === nextH) {
      return;
    }
    this.#state.document.width = nextW;
    this.#state.document.height = nextH;
    this.#notify(['canvas'], { action: 'setCanvasSize', width: nextW, height: nextH });
  }

  replaceDocument({ width, height, layers }) {
    this.#state.document.width = clamp(Math.round(width), CANVAS_LIMITS.minWidth, CANVAS_LIMITS.maxWidth);
    this.#state.document.height = clamp(Math.round(height), CANVAS_LIMITS.minHeight, CANVAS_LIMITS.maxHeight);
    this.#state.document.layers = [...layers];
    this.#state.selection.layerId = layers.length > 0 ? layers[layers.length - 1].id : null;
    this.#notify(['canvas', 'layers', 'selection'], { action: 'replaceDocument' });
  }

  setSelection(layerId) {
    const validId = layerId !== null && layerId !== undefined && this.getLayerById(layerId) ? layerId : null;
    if (this.#state.selection.layerId === validId) return;
    this.#state.selection.layerId = validId;
    this.#notify(['selection'], { action: 'setSelection', layerId: validId });
  }

  setZoom(zoom) {
    const nextZoom = clamp(Number(zoom) || 1, ZOOM_LIMITS.min, ZOOM_LIMITS.max);
    if (Math.abs(this.#state.viewport.zoom - nextZoom) < 1e-6) return;
    this.#state.viewport.zoom = nextZoom;
    this.#notify(['viewport'], { action: 'setZoom', zoom: nextZoom });
  }

  setActiveTool(toolId) {
    if (this.#state.ui.activeTool === toolId) return;
    this.#state.ui.activeTool = toolId;
    this.#notify(['tool'], { action: 'setActiveTool', toolId });
  }

  #notify(channels, meta) {
    const fired = new Set();
    for (const ch of [...channels, 'any']) {
      const set = this.#channels.get(ch);
      if (!set) continue;
      for (const listener of [...set]) {
        if (fired.has(listener) && ch === 'any') continue;
        fired.add(listener);
        listener(this.#state, { channel: ch, ...meta });
      }
    }
  }
}
