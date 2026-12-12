import { CANVAS_LIMITS, EVENTS } from '../config/constants.js';
import { ResizeCanvasCommand } from '../domain/commands/index.js';
import { Component } from './Component.js';

/**
 * Manages topbar controls: canvas dimensions, undo/redo, project save/load, and export.
 */
export class TopBar extends Component {
  #store;
  #commandManager;
  #exportService;
  #projectService;
  #eventBus;

  #wSlider;
  #hSlider;
  #wNum;
  #hNum;
  #btnUndo;
  #btnRedo;
  #projectFileInput;

  #origSize = null;

  constructor({ store, commandManager, exportService, projectService, eventBus }) {
    super();
    this.#store = store;
    this.#commandManager = commandManager;
    this.#exportService = exportService;
    this.#projectService = projectService;
    this.#eventBus = eventBus;
  }

  mount() {
    this.#wSlider = document.getElementById('canvas-w-slider');
    this.#hSlider = document.getElementById('canvas-h-slider');
    this.#wNum = document.getElementById('canvas-w');
    this.#hNum = document.getElementById('canvas-h');
    this.#btnUndo = document.getElementById('btn-undo');
    this.#btnRedo = document.getElementById('btn-redo');
    this.#projectFileInput = document.getElementById('project-file-input');

    const btnCopy = document.getElementById('btn-export-copy');
    const btnDownload = document.getElementById('btn-export-download');
    const btnSaveProject = document.getElementById('btn-project-save');
    const btnLoadProject = document.getElementById('btn-project-load');

    this.on(this.#btnUndo, 'click', () => this.#commandManager.undo());
    this.on(this.#btnRedo, 'click', () => this.#commandManager.redo());
    this.on(btnCopy, 'click', () => this.#exportService.copyToClipboard());
    this.on(btnDownload, 'click', () => this.#exportService.download());
    this.on(btnSaveProject, 'click', () => this.#projectService.exportProjectFile());
    this.on(btnLoadProject, 'click', () => this.#projectFileInput?.click());

    this.on(this.#projectFileInput, 'change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        await this.#projectService.importProjectFile(file);
        this.#eventBus.emit(EVENTS.CANVAS_FIT);
      } catch (err) {
        this.#eventBus.emit(EVENTS.TOAST, {
          message: err?.message || 'Failed to load project file',
          type: 'error',
        });
      } finally {
        e.target.value = '';
      }
    });

    this.#bindSizeInput(this.#wSlider, this.#wNum, 'width');
    this.#bindSizeInput(this.#hSlider, this.#hNum, 'height');

    this.track(this.#store.subscribe('canvas', () => this.#syncDimensions()));
    this.track(
      this.#eventBus.on(EVENTS.HISTORY_CHANGED, (info) => this.#syncHistoryButtons(info))
    );

    this.#syncDimensions();
    this.#syncHistoryButtons(this.#commandManager.getStackInfo());
  }

  #bindSizeInput(slider, numInput, axis) {
    const captureOrig = () => {
      if (!this.#origSize) {
        this.#origSize = this.#store.getCanvasSize();
      }
    };

    const preview = (rawVal) => {
      captureOrig();
      const val = parseInt(rawVal, 10);
      if (!Number.isFinite(val)) return;
      const min = axis === 'width' ? CANVAS_LIMITS.minWidth : CANVAS_LIMITS.minHeight;
      const max = axis === 'width' ? CANVAS_LIMITS.maxWidth : CANVAS_LIMITS.maxHeight;
      if (val < min || val > max) return;

      const cur = this.#store.getCanvasSize();
      const next = {
        width: axis === 'width' ? val : cur.width,
        height: axis === 'height' ? val : cur.height,
      };
      this.#store.setCanvasSize(next.width, next.height);
    };

    const commit = (rawVal) => {
      const val = parseInt(rawVal, 10);
      if (!Number.isFinite(val)) {
        this.#origSize = null;
        this.#syncDimensions();
        return;
      }
      const prev = this.#origSize || this.#store.getCanvasSize();
      this.#origSize = null;

      const min = axis === 'width' ? CANVAS_LIMITS.minWidth : CANVAS_LIMITS.minHeight;
      const max = axis === 'width' ? CANVAS_LIMITS.maxWidth : CANVAS_LIMITS.maxHeight;
      const clamped = Math.max(min, Math.min(max, val));

      const next = {
        width: axis === 'width' ? clamped : prev.width,
        height: axis === 'height' ? clamped : prev.height,
      };

      if (next.width !== prev.width || next.height !== prev.height) {
        this.#store.setCanvasSize(next.width, next.height);
        this.#commandManager.pushExecuted(
          new ResizeCanvasCommand(this.#store, prev, next, `Resize Canvas (${next.width}×${next.height})`)
        );
      } else {
        this.#syncDimensions();
      }
    };

    this.on(slider, 'pointerdown', captureOrig);
    this.on(numInput, 'focus', captureOrig);
    this.on(slider, 'input', () => {
      numInput.value = slider.value;
      preview(slider.value);
    });
    this.on(slider, 'change', () => commit(slider.value));
    this.on(numInput, 'input', () => {
      slider.value = numInput.value;
      preview(numInput.value);
    });
    this.on(numInput, 'change', () => commit(numInput.value));
  }

  #syncDimensions() {
    const { width, height } = this.#store.getCanvasSize();
    if (this.#wSlider) this.#wSlider.value = String(width);
    if (this.#wNum) this.#wNum.value = String(width);
    if (this.#hSlider) this.#hSlider.value = String(height);
    if (this.#hNum) this.#hNum.value = String(height);
  }

  #syncHistoryButtons(info) {
    if (this.#btnUndo) {
      this.#btnUndo.disabled = !info.canUndo;
      this.#btnUndo.title = info.undoLabel
        ? `Undo: ${info.undoLabel} (Ctrl+Z)`
        : 'Undo (Ctrl+Z)';
    }
    if (this.#btnRedo) {
      this.#btnRedo.disabled = !info.canRedo;
      this.#btnRedo.title = info.redoLabel
        ? `Redo: ${info.redoLabel} (Ctrl+Y)`
        : 'Redo (Ctrl+Y)';
    }
  }
}
