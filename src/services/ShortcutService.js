import { EVENTS } from '../config/constants.js';
import {
  AddLayerCommand,
  RemoveLayerCommand,
  UpdateLayerCommand,
} from '../domain/commands/index.js';

/**
 * Centralized keyboard shortcut handler.
 */
export class ShortcutService {
  #store;
  #commandManager;
  #toolManager;
  #layerFactory;
  #projectService;
  #eventBus;
  #modalService;
  #onKeyDown;
  #bound = false;

  constructor({
    store,
    commandManager,
    toolManager,
    layerFactory,
    projectService,
    eventBus,
    modalService,
  }) {
    this.#store = store;
    this.#commandManager = commandManager;
    this.#toolManager = toolManager;
    this.#layerFactory = layerFactory;
    this.#projectService = projectService;
    this.#eventBus = eventBus;
    this.#modalService = modalService;

    this.#onKeyDown = (e) => this.handleKeyDown(e);
  }

  bind() {
    if (this.#bound || typeof document === 'undefined') return;
    document.addEventListener('keydown', this.#onKeyDown);
    this.#bound = true;
  }

  destroy() {
    if (!this.#bound || typeof document === 'undefined') return;
    document.removeEventListener('keydown', this.#onKeyDown);
    this.#bound = false;
  }

  handleKeyDown(e) {
    if (this.#modalService?.isOpen?.()) return;

    const active = typeof document !== 'undefined' ? document.activeElement : null;
    const tag = active?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || active?.isContentEditable) {
      return;
    }

    const key = (e.key || '').toLowerCase();
    const mod = e.ctrlKey || e.metaKey;

    if (mod) {
      if (key === 'z' && e.shiftKey) {
        e.preventDefault();
        this.#commandManager.redo();
        return;
      }
      if (key === 'z') {
        e.preventDefault();
        this.#commandManager.undo();
        return;
      }
      if (key === 'y') {
        e.preventDefault();
        this.#commandManager.redo();
        return;
      }
      if (key === 'd') {
        e.preventDefault();
        this.duplicateSelectedLayer();
        return;
      }
      if (key === 's') {
        e.preventDefault();
        this.#projectService?.exportProjectFile();
        return;
      }
      return;
    }

    if (key === 'v') { this.#toolManager.setTool('select'); return; }
    if (key === 'c') { this.#toolManager.setTool('crop'); return; }
    if (key === 'p') { this.#toolManager.setTool('pen'); return; }
    if (key === 't') { this.#toolManager.setTool('text'); return; }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      const selectedId = this.#store.getSelectedId();
      if (selectedId !== null) {
        e.preventDefault();
        this.#commandManager.execute(new RemoveLayerCommand(this.#store, selectedId));
      }
      return;
    }

    if (this.#toolManager.onKeyDown(e)) {
      e.preventDefault();
      return;
    }

    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      const layer = this.#store.getSelectedLayer();
      if (!layer) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      const cmd = UpdateLayerCommand.fromLayer(
        this.#store,
        layer.id,
        { x: layer.x + dx, y: layer.y + dy },
        `Nudge ${layer.name}`
      );
      this.#commandManager.execute(cmd);
    }
  }

  duplicateSelectedLayer() {
    const layer = this.#store.getSelectedLayer();
    if (!layer) return false;
    const copy = this.#layerFactory.clone(layer);
    this.#commandManager.execute(new AddLayerCommand(this.#store, copy, { label: `Duplicate ${layer.name}` }));
    this.#eventBus.emit(EVENTS.TOAST, { message: 'Layer duplicated ✓', type: 'success' });
    return true;
  }
}
