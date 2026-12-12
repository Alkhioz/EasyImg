import { EVENTS, ZOOM_LIMITS } from '../config/constants.js';
import { AddLayerCommand } from '../domain/commands/index.js';
import { Component } from './Component.js';

/**
 * Interactive Canvas Viewport handling zoom, pointer translation, drag-drop, and render scheduling.
 */
export class CanvasViewport extends Component {
  #store;
  #toolManager;
  #commandManager;
  #layerFactory;
  #imageLoader;
  #canvasRenderer;
  #overlayRenderer;
  #renderScheduler;
  #eventBus;

  #mainCanvas;
  #overlayCanvas;
  #ctx;
  #octx;
  #wrapper;
  #scrollContainer;
  #canvasArea;
  #zoomLabel;
  #penTip;
  #cropTip;

  #isPointerActive = false;

  constructor({
    store,
    toolManager,
    commandManager,
    layerFactory,
    imageLoader,
    canvasRenderer,
    overlayRenderer,
    renderScheduler,
    eventBus,
  }) {
    super();
    this.#store = store;
    this.#toolManager = toolManager;
    this.#commandManager = commandManager;
    this.#layerFactory = layerFactory;
    this.#imageLoader = imageLoader;
    this.#canvasRenderer = canvasRenderer;
    this.#overlayRenderer = overlayRenderer;
    this.#renderScheduler = renderScheduler;
    this.#eventBus = eventBus;
  }

  mount() {
    this.#mainCanvas = document.getElementById('main-canvas');
    this.#overlayCanvas = document.getElementById('overlay-canvas');
    this.#ctx = this.#mainCanvas.getContext('2d');
    this.#octx = this.#overlayCanvas.getContext('2d');
    this.#wrapper = document.getElementById('canvas-wrapper');
    this.#scrollContainer = document.getElementById('canvas-scroll-container');
    this.#canvasArea = document.getElementById('canvas-area');
    this.#zoomLabel = document.getElementById('zoom-label');
    this.#penTip = document.getElementById('pen-instructions');
    this.#cropTip = document.getElementById('crop-instructions');

    this.#overlayCanvas.style.pointerEvents = 'auto';

    // Zoom controls
    this.on(document.getElementById('btn-zoom-in'), 'click', () => {
      this.#store.setZoom(this.#store.getZoom() * ZOOM_LIMITS.stepFactor);
    });
    this.on(document.getElementById('btn-zoom-out'), 'click', () => {
      this.#store.setZoom(this.#store.getZoom() / ZOOM_LIMITS.stepFactor);
    });
    this.on(document.getElementById('btn-zoom-fit'), 'click', () => this.fitZoom());

    this.on(
      this.#scrollContainer,
      'wheel',
      (e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const factor = e.deltaY < 0 ? ZOOM_LIMITS.wheelFactor : 1 / ZOOM_LIMITS.wheelFactor;
          this.#store.setZoom(this.#store.getZoom() * factor);
        }
      },
      { passive: false }
    );

    // Pointer events on overlay + document drag tracking
    this.on(this.#overlayCanvas, 'mousedown', (e) => {
      if (e.button === 2) return;
      this.#isPointerActive = true;
      const pt = this.#canvasPoint(e);
      this.#toolManager.onPointerDown(pt, e, { measureCtx: this.#ctx });
      this.#renderScheduler.invalidateOverlay();
    });

    this.on(document, 'mousemove', (e) => {
      const overCanvas = e.target === this.#overlayCanvas;
      if (!this.#isPointerActive && !overCanvas) return;

      const pt = this.#canvasPoint(e);
      this.#toolManager.onPointerMove(pt, e, { measureCtx: this.#ctx });
      if (overCanvas || this.#isPointerActive) {
        this.#overlayCanvas.style.cursor = this.#toolManager.getCursor(pt, {
          measureCtx: this.#ctx,
        });
        this.#renderScheduler.invalidateOverlay();
      }
    });

    this.on(document, 'mouseup', (e) => {
      if (!this.#isPointerActive) return;
      this.#isPointerActive = false;
      const pt = this.#canvasPoint(e);
      this.#toolManager.onPointerUp(pt, e, { measureCtx: this.#ctx });
      this.#overlayCanvas.style.cursor = this.#toolManager.getCursor(pt, {
        measureCtx: this.#ctx,
      });
      this.#renderScheduler.invalidateOverlay();
    });

    this.on(this.#overlayCanvas, 'dblclick', (e) => {
      const pt = this.#canvasPoint(e);
      this.#toolManager.onDoubleClick(pt, e, { measureCtx: this.#ctx });
      this.#renderScheduler.invalidateOverlay();
    });

    this.on(this.#overlayCanvas, 'contextmenu', (e) => {
      e.preventDefault();
      const pt = this.#canvasPoint(e);
      this.#toolManager.onContextMenu(pt, e, { measureCtx: this.#ctx });
      this.#renderScheduler.invalidateOverlay();
    });

    // Drag-and-drop files & image URIs
    this.on(this.#canvasArea, 'dragover', (e) => {
      e.preventDefault();
      this.#canvasArea.classList.add('dragover');
    });
    this.on(this.#canvasArea, 'dragleave', () => {
      this.#canvasArea.classList.remove('dragover');
    });
    this.on(this.#canvasArea, 'drop', async (e) => {
      e.preventDefault();
      this.#canvasArea.classList.remove('dragover');
      await this.#handleDrop(e);
    });

    // Native clipboard paste (Ctrl+V / Cmd+V)
    this.on(document, 'paste', async (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            await this.#addImageFromFile(file);
            return;
          }
        }
      }
    });

    // Store & EventBus subscriptions
    this.track(
      this.#store.subscribe('canvas', () => {
        this.#applyCanvasDimensions();
        this.#renderScheduler.invalidateMain();
      })
    );
    this.track(
      this.#store.subscribe('layers', () => {
        this.#renderScheduler.invalidateMain();
      })
    );
    this.track(
      this.#store.subscribe('selection', () => {
        this.#renderScheduler.invalidateOverlay();
      })
    );
    this.track(
      this.#store.subscribe('tool', () => {
        this.#syncToolTips();
        this.#renderScheduler.invalidateOverlay();
      })
    );
    this.track(
      this.#store.subscribe('viewport', () => {
        this.#applyZoom();
        this.#renderScheduler.invalidateOverlay();
      })
    );
    this.track(this.#eventBus.on(EVENTS.CANVAS_FIT, () => this.fitZoom()));

    this.#applyCanvasDimensions();
    this.#applyZoom();
    this.#syncToolTips();
    this.#renderScheduler.invalidateMain();
  }

  getMeasureContext() {
    return this.#ctx;
  }

  renderMainNow() {
    this.#canvasRenderer.render(this.#ctx, this.#store.getDocument());
  }

  renderOverlayNow() {
    this.#overlayRenderer.render(this.#octx, this.#ctx);
  }

  fitZoom() {
    if (!this.#scrollContainer) return;
    const { width, height } = this.#store.getCanvasSize();
    const availW = Math.max(100, this.#scrollContainer.clientWidth - ZOOM_LIMITS.fitPadding);
    const availH = Math.max(100, this.#scrollContainer.clientHeight - ZOOM_LIMITS.fitPadding);
    const z = Math.min(availW / width, availH / height, 1);
    this.#store.setZoom(z);
  }

  #canvasPoint(e) {
    const rect = this.#wrapper.getBoundingClientRect();
    const zoom = this.#store.getZoom();
    return {
      x: (e.clientX - rect.left) / zoom,
      y: (e.clientY - rect.top) / zoom,
    };
  }

  #applyCanvasDimensions() {
    const { width, height } = this.#store.getCanvasSize();
    for (const c of [this.#mainCanvas, this.#overlayCanvas]) {
      c.width = width;
      c.height = height;
      c.style.width = `${width}px`;
      c.style.height = `${height}px`;
      c.style.position = 'absolute';
    }
    this.#wrapper.style.width = `${width}px`;
    this.#wrapper.style.height = `${height}px`;
  }

  #applyZoom() {
    const zoom = this.#store.getZoom();
    this.#wrapper.style.transform = `scale(${zoom})`;
    this.#wrapper.style.transformOrigin = 'center center';
    if (this.#zoomLabel) {
      this.#zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
    }
  }

  #syncToolTips() {
    const tool = this.#store.getActiveTool();
    if (this.#penTip) this.#penTip.style.display = tool === 'pen' ? '' : 'none';
    if (this.#cropTip) this.#cropTip.style.display = tool === 'crop' ? '' : 'none';
  }

  async #handleDrop(e) {
    const files = [...(e.dataTransfer?.files || [])];
    for (const file of files) {
      await this.#addImageFromFile(file);
    }
    if (files.length > 0) return;

    const items = [...(e.dataTransfer?.items || [])];
    for (const item of items) {
      if (item.kind === 'string' && item.type === 'text/uri-list') {
        item.getAsString(async (url) => {
          try {
            const loaded = await this.#imageLoader.loadFromUrl(url, 'Dropped');
            const { width, height } = this.#store.getCanvasSize();
            const layer = this.#layerFactory.createImage(loaded.img, {
              name: loaded.name,
              src: loaded.src,
              canvasWidth: width,
              canvasHeight: height,
            });
            this.#commandManager.execute(new AddLayerCommand(this.#store, layer));
          } catch {
            this.#eventBus.emit(EVENTS.TOAST, {
              message: 'Could not load dropped image URL',
              type: 'error',
            });
          }
        });
      }
    }
  }

  async #addImageFromFile(file) {
    try {
      const loaded = await this.#imageLoader.loadFromFile(file);
      const { width, height } = this.#store.getCanvasSize();
      const layer = this.#layerFactory.createImage(loaded.img, {
        name: loaded.name,
        src: loaded.src,
        canvasWidth: width,
        canvasHeight: height,
      });
      this.#commandManager.execute(new AddLayerCommand(this.#store, layer));
    } catch {
      this.#eventBus.emit(EVENTS.TOAST, { message: 'Could not load image', type: 'error' });
    }
  }
}
