import { CANVAS_LIMITS, LAYER_LIMITS } from '../config/constants.js';
import { ImageLayer, TextLayer } from './Layer.js';

/**
 * Factory Method + Prototype helper for creating, cloning, and rehydrating layers.
 */
export class LayerFactory {
  #nextId = 0;

  nextId() {
    return ++this.#nextId;
  }

  /**
   * Ensures future generated IDs never collide with imported layers.
   * @param {Array<{ id: number }>} layers
   */
  syncIdCounter(layers = []) {
    let maxId = this.#nextId;
    for (const layer of layers) {
      if (typeof layer?.id === 'number' && layer.id > maxId) {
        maxId = layer.id;
      }
    }
    this.#nextId = maxId;
  }

  /**
   * Creates a centered ImageLayer fitted proportionally to the canvas.
   * @param {HTMLImageElement | { naturalWidth: number, naturalHeight: number, src?: string }} img
   * @param {{ name?: string, src?: string, canvasWidth?: number, canvasHeight?: number }} [options]
   * @returns {ImageLayer}
   */
  createImage(img, {
    name,
    src,
    canvasWidth = CANVAS_LIMITS.defaultWidth,
    canvasHeight = CANVAS_LIMITS.defaultHeight,
  } = {}) {
    const id = this.nextId();
    const natW = Math.max(1, img.naturalWidth || img.width || 100);
    const natH = Math.max(1, img.naturalHeight || img.height || 100);
    const aspect = natW / natH;
    const maxW = Math.min(canvasWidth * 0.8, natW);
    const maxH = maxW / aspect;

    return new ImageLayer({
      id,
      name: name || `Image ${id}`,
      img,
      src: src || img.src || '',
      x: (canvasWidth - maxW) / 2,
      y: (canvasHeight - maxH) / 2,
      w: maxW,
      h: maxH,
    });
  }

  /**
   * Creates a centered TextLayer.
   * @param {string} [text]
   * @param {{ canvasWidth?: number, canvasHeight?: number, [key: string]: any }} [options]
   * @returns {TextLayer}
   */
  createText(text = 'Double-click to edit', {
    canvasWidth = CANVAS_LIMITS.defaultWidth,
    canvasHeight = CANVAS_LIMITS.defaultHeight,
    ...overrides
  } = {}) {
    const id = this.nextId();
    return new TextLayer({
      id,
      name: overrides.name || `Text ${id}`,
      text,
      x: overrides.x ?? canvasWidth / 2,
      y: overrides.y ?? canvasHeight / 2,
      ...overrides,
    });
  }

  /**
   * Clones an existing layer (Prototype pattern) with a new unique ID.
   * @param {ImageLayer | TextLayer} layer
   * @param {{ offset?: number }} [options]
   * @returns {ImageLayer | TextLayer}
   */
  clone(layer, { offset = LAYER_LIMITS.duplicateOffset } = {}) {
    return layer.clone(this.nextId(), { offset });
  }

  /**
   * Rehydrates a serialized layer object from JSON.
   * @param {object} json
   * @param {(src: string) => Promise<HTMLImageElement>} loadImageBySrc
   * @returns {Promise<ImageLayer | TextLayer>}
   */
  async fromJSON(json, loadImageBySrc) {
    if (!json || typeof json !== 'object') {
      throw new Error('Invalid serialized layer payload');
    }
    const id = typeof json.id === 'number' ? json.id : this.nextId();
    this.syncIdCounter([{ id }]);

    if (json.type === 'text') {
      return new TextLayer({ ...json, id });
    }

    if (json.type === 'image') {
      if (!json.src) {
        throw new Error(`Image layer "${json.name || id}" is missing image source data`);
      }
      const img = await loadImageBySrc(json.src);
      return new ImageLayer({ ...json, id, img });
    }

    throw new Error(`Unsupported layer type "${json.type}"`);
  }
}
