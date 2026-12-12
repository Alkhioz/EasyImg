import { EVENTS } from '../config/constants.js';

/**
 * State Machine managing interactive tool registration, lifecycle, and event dispatch.
 */
export class ToolManager {
  #tools = new Map();
  #store;
  #eventBus;

  constructor({ store, eventBus }) {
    this.#store = store;
    this.#eventBus = eventBus;
  }

  register(tool) {
    this.#tools.set(tool.id, tool);
    return this;
  }

  getActiveTool() {
    return this.#tools.get(this.#store.getActiveTool()) || null;
  }

  getTool(id) {
    return this.#tools.get(id) || null;
  }

  setTool(toolId) {
    const next = this.#tools.get(toolId);
    if (!next) {
      throw new Error(`Unknown tool "${toolId}"`);
    }

    const prev = this.getActiveTool();
    if (prev && prev.id !== toolId) {
      prev.onDeactivate();
    }

    this.#store.setActiveTool(toolId);
    this.#eventBus?.emit(EVENTS.TOOL_CHANGED, { toolId });
    next.onActivate();
  }

  onPointerDown(pt, event, ctx) {
    this.getActiveTool()?.onPointerDown(pt, event, ctx);
  }

  onPointerMove(pt, event, ctx) {
    this.getActiveTool()?.onPointerMove(pt, event, ctx);
  }

  onPointerUp(pt, event, ctx) {
    this.getActiveTool()?.onPointerUp(pt, event, ctx);
  }

  onDoubleClick(pt, event, ctx) {
    this.getActiveTool()?.onDoubleClick(pt, event, ctx);
  }

  onContextMenu(pt, event, ctx) {
    this.getActiveTool()?.onContextMenu(pt, event, ctx);
  }

  onKeyDown(event) {
    return Boolean(this.getActiveTool()?.onKeyDown(event));
  }

  getCursor(pt, ctx) {
    return this.getActiveTool()?.getCursor(pt, ctx) || 'default';
  }

  renderOverlay(octx, helpers) {
    this.getActiveTool()?.renderOverlay(octx, helpers);
  }
}
