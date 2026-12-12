import { EVENTS } from '../config/constants.js';

/**
 * Loads raster images from Files, Blobs, URLs, and Clipboard without leaking ObjectURLs.
 */
export class ImageLoaderService {
  #eventBus;

  constructor({ eventBus }) {
    this.#eventBus = eventBus;
  }

  /**
   * Loads an image from a File or Blob as a serializable DataURL.
   * @param {Blob} blob
   * @param {string} [name]
   * @returns {Promise<{ img: HTMLImageElement, name: string, src: string }>}
   */
  loadFromBlob(blob, name = 'Pasted') {
    return new Promise((resolve, reject) => {
      if (!blob || !blob.type?.startsWith('image/')) {
        reject(new Error('Selected file is not a supported image'));
        return;
      }
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const src = String(e.target?.result || '');
          const img = await this.loadFromSrc(src);
          resolve({ img, name: name.replace(/\.[^.]+$/, '') || 'Image', src });
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.readAsDataURL(blob);
    });
  }

  loadFromFile(file) {
    return this.loadFromBlob(file, file?.name || 'Image');
  }

  /**
   * Loads an HTMLImageElement from a DataURL or external CORS-enabled URL.
   * @param {string} src
   * @returns {Promise<HTMLImageElement>}
   */
  loadFromSrc(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (!src.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode image'));
      img.src = src;
    });
  }

  async loadFromUrl(url, name = 'Dropped') {
    const img = await this.loadFromSrc(url);
    return { img, name, src: url };
  }

  async pasteFromClipboard() {
    try {
      if (!navigator.clipboard?.read) {
        throw new Error('Clipboard read API unavailable');
      }
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((t) => t.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          return await this.loadFromBlob(blob, 'Pasted');
        }
      }
      this.#eventBus.emit(EVENTS.TOAST, { message: 'No image in clipboard', type: 'error' });
      return null;
    } catch {
      this.#eventBus.emit(EVENTS.TOAST, {
        message: 'Clipboard read failed — use Ctrl+V on canvas',
        type: 'error',
      });
      return null;
    }
  }
}
