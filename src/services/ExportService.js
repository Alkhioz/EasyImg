import { EVENTS } from '../config/constants.js';

/**
 * Facade for compositing and exporting the canvas via CanvasRenderer.
 */
export class ExportService {
  #store;
  #canvasRenderer;
  #eventBus;

  constructor({ store, canvasRenderer, eventBus }) {
    this.#store = store;
    this.#canvasRenderer = canvasRenderer;
    this.#eventBus = eventBus;
  }

  /**
   * Composites visible layers onto an offscreen canvas at full document resolution.
   * @param {{ mimeType?: string, quality?: number }} [options]
   * @returns {Promise<Blob>}
   */
  compositeToBlob({ mimeType = 'image/png', quality = 0.92 } = {}) {
    return new Promise((resolve, reject) => {
      const doc = this.#store.getDocument();
      const offscreen = document.createElement('canvas');
      offscreen.width = doc.width;
      offscreen.height = doc.height;

      const offCtx = offscreen.getContext('2d');
      if (!offCtx) {
        reject(new Error('Could not acquire 2D context for export'));
        return;
      }

      this.#canvasRenderer.render(offCtx, doc);
      offscreen.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Canvas export produced an empty blob'));
        },
        mimeType,
        quality
      );
    });
  }

  async download({ filename = 'meme.png', mimeType = 'image/png', quality = 0.92 } = {}) {
    try {
      const blob = await this.compositeToBlob({ mimeType, quality });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.#eventBus.emit(EVENTS.TOAST, { message: 'Downloaded!', type: 'success' });
    } catch {
      this.#eventBus.emit(EVENTS.TOAST, { message: 'Export failed', type: 'error' });
    }
  }

  async copyToClipboard() {
    try {
      const blob = await this.compositeToBlob({ mimeType: 'image/png' });
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      this.#eventBus.emit(EVENTS.TOAST, { message: 'Copied to clipboard ✓', type: 'success' });
    } catch {
      this.#eventBus.emit(EVENTS.TOAST, {
        message: 'Copy failed — check permissions or tainted cross-origin images',
        type: 'error',
      });
    }
  }
}
