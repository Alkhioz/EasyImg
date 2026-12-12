import { EVENTS, STORAGE_KEYS } from '../config/constants.js';

const PROJECT_SCHEMA_VERSION = 1;

/**
 * Handles JSON project serialization, file import/export, and debounced autosave.
 */
export class ProjectService {
  #store;
  #layerFactory;
  #commandManager;
  #imageLoader;
  #eventBus;
  #logger;
  #storage;
  #autosaveTimer = null;

  constructor({
    store,
    layerFactory,
    commandManager,
    imageLoader,
    eventBus,
    logger,
    storage = typeof window !== 'undefined' ? window.localStorage : null,
  }) {
    this.#store = store;
    this.#layerFactory = layerFactory;
    this.#commandManager = commandManager;
    this.#imageLoader = imageLoader;
    this.#eventBus = eventBus;
    this.#logger = logger;
    this.#storage = storage;
  }

  serialize() {
    const doc = this.#store.getDocument();
    return {
      version: PROJECT_SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      width: doc.width,
      height: doc.height,
      layers: doc.layers.map((layer) => layer.toJSON()),
    };
  }

  async deserialize(payload) {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Project file is empty or malformed');
    }
    if (payload.version !== PROJECT_SCHEMA_VERSION) {
      throw new Error(`Unsupported project version "${payload.version}"`);
    }
    if (!Number.isFinite(payload.width) || !Number.isFinite(payload.height) || !Array.isArray(payload.layers)) {
      throw new Error('Project file is missing required document fields');
    }

    const hydrated = [];
    for (const rawLayer of payload.layers) {
      const layer = await this.#layerFactory.fromJSON(rawLayer, (src) =>
        this.#imageLoader.loadFromSrc(src)
      );
      hydrated.push(layer);
    }

    this.#layerFactory.syncIdCounter(hydrated);
    this.#store.replaceDocument({
      width: payload.width,
      height: payload.height,
      layers: hydrated,
    });
    this.#commandManager.clear();
    this.#eventBus.emit(EVENTS.PROJECT_LOADED, { layerCount: hydrated.length });
  }

  exportProjectFile(filename = 'project.easyimg.json') {
    const json = JSON.stringify(this.serialize(), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.#eventBus.emit(EVENTS.TOAST, { message: 'Project saved ✓', type: 'success' });
  }

  async importProjectFile(file) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    await this.deserialize(parsed);
    this.#eventBus.emit(EVENTS.TOAST, { message: 'Project loaded ✓', type: 'success' });
  }

  scheduleAutosave(delayMs = 800) {
    if (!this.#storage) return;
    clearTimeout(this.#autosaveTimer);
    this.#autosaveTimer = setTimeout(() => {
      this.saveAutosaveNow();
    }, delayMs);
  }

  saveAutosaveNow() {
    if (!this.#storage) return false;
    try {
      const payload = JSON.stringify(this.serialize());
      this.#storage.setItem(STORAGE_KEYS.autosave, payload);
      return true;
    } catch (err) {
      this.#logger?.warn('ProjectService', 'Autosave failed (storage quota or access)', err);
      return false;
    }
  }

  async restoreAutosave() {
    if (!this.#storage) return false;
    try {
      const raw = this.#storage.getItem(STORAGE_KEYS.autosave);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      await this.deserialize(parsed);
      return true;
    } catch (err) {
      this.#logger?.warn('ProjectService', 'Could not restore autosaved project', err);
      return false;
    }
  }

  clearAutosave() {
    clearTimeout(this.#autosaveTimer);
    this.#storage?.removeItem(STORAGE_KEYS.autosave);
  }

  destroy() {
    clearTimeout(this.#autosaveTimer);
  }
}
