import { EVENTS } from '../config/constants.js';
import { AddLayerCommand } from '../domain/commands/index.js';
import { Component } from './Component.js';

/**
 * Manages the left tool palette and image/clipboard import triggers.
 */
export class Toolbar extends Component {
  #store;
  #toolManager;
  #commandManager;
  #layerFactory;
  #imageLoader;
  #eventBus;

  #toolButtons = [];

  constructor({ store, toolManager, commandManager, layerFactory, imageLoader, eventBus }) {
    super();
    this.#store = store;
    this.#toolManager = toolManager;
    this.#commandManager = commandManager;
    this.#layerFactory = layerFactory;
    this.#imageLoader = imageLoader;
    this.#eventBus = eventBus;
  }

  mount() {
    this.#toolButtons = [...document.querySelectorAll('.tool-btn[data-tool]')];
    for (const btn of this.#toolButtons) {
      this.on(btn, 'click', () => {
        this.#toolManager.setTool(btn.dataset.tool);
      });
    }

    const fileInput = document.getElementById('file-input');
    const btnAddImage = document.getElementById('btn-add-image');
    const btnPasteImage = document.getElementById('btn-paste-image');

    this.on(btnAddImage, 'click', () => fileInput?.click());
    this.on(fileInput, 'change', async (e) => {
      const files = [...(e.target.files || [])];
      for (const file of files) {
        await this.#addImageFile(file);
      }
      e.target.value = '';
    });

    this.on(btnPasteImage, 'click', async () => {
      const loaded = await this.#imageLoader.pasteFromClipboard();
      if (loaded) {
        this.#pushImageLayer(loaded);
      }
    });

    this.track(this.#store.subscribe('tool', () => this.#syncActiveTool()));
    this.#syncActiveTool();
  }

  async #addImageFile(file) {
    try {
      const loaded = await this.#imageLoader.loadFromFile(file);
      this.#pushImageLayer(loaded);
    } catch {
      this.#eventBus.emit(EVENTS.TOAST, { message: 'Could not load image', type: 'error' });
    }
  }

  #pushImageLayer({ img, name, src }) {
    const { width, height } = this.#store.getCanvasSize();
    const layer = this.#layerFactory.createImage(img, {
      name,
      src,
      canvasWidth: width,
      canvasHeight: height,
    });
    this.#commandManager.execute(new AddLayerCommand(this.#store, layer));
  }

  #syncActiveTool() {
    const active = this.#store.getActiveTool();
    for (const btn of this.#toolButtons) {
      const isActive = btn.dataset.tool === active;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
  }
}
