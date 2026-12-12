import { EVENTS, HISTORY_LIMITS } from '../config/constants.js';

/**
 * Bounded Command / Memento history manager for undoable state transitions.
 */
export class CommandManager {
  #stack = [];
  #ptr = -1;
  #maxDepth;
  #eventBus;

  /**
   * @param {{ eventBus: import('./EventBus.js').EventBus, maxDepth?: number }} deps
   */
  constructor({ eventBus, maxDepth = HISTORY_LIMITS.maxDepth }) {
    this.#eventBus = eventBus;
    this.#maxDepth = Math.max(1, maxDepth);
  }

  /**
   * Executes a command and appends it to the undo stack.
   * @param {{ execute: () => void, undo: () => void, label?: string }} cmd
   */
  execute(cmd) {
    this.#assertCommand(cmd);
    cmd.execute();
    this.#push(cmd);
  }

  /**
   * Records a command whose effect was already applied live (e.g., pointer drag or live slider).
   * @param {{ execute: () => void, undo: () => void, label?: string }} cmd
   */
  pushExecuted(cmd) {
    this.#assertCommand(cmd);
    this.#push(cmd);
  }

  canUndo() {
    return this.#ptr >= 0;
  }

  canRedo() {
    return this.#ptr < this.#stack.length - 1;
  }

  getUndoLabel() {
    return this.canUndo() ? (this.#stack[this.#ptr].label || 'Action') : null;
  }

  getRedoLabel() {
    return this.canRedo() ? (this.#stack[this.#ptr + 1].label || 'Action') : null;
  }

  getStackInfo() {
    return {
      depth: this.#stack.length,
      pointer: this.#ptr,
      canUndo: this.canUndo(),
      canRedo: this.canRedo(),
      undoLabel: this.getUndoLabel(),
      redoLabel: this.getRedoLabel(),
    };
  }

  undo() {
    if (!this.canUndo()) return false;
    const cmd = this.#stack[this.#ptr];
    cmd.undo();
    this.#ptr--;
    this.#emitChanged();
    return true;
  }

  redo() {
    if (!this.canRedo()) return false;
    this.#ptr++;
    const cmd = this.#stack[this.#ptr];
    cmd.execute();
    this.#emitChanged();
    return true;
  }

  clear() {
    this.#stack = [];
    this.#ptr = -1;
    this.#emitChanged();
  }

  #push(cmd) {
    // Discard redo branch
    this.#stack.splice(this.#ptr + 1);
    this.#stack.push(cmd);
    if (this.#stack.length > this.#maxDepth) {
      const overflow = this.#stack.length - this.#maxDepth;
      this.#stack.splice(0, overflow);
    }
    this.#ptr = this.#stack.length - 1;
    this.#emitChanged();
  }

  #emitChanged() {
    this.#eventBus?.emit(EVENTS.HISTORY_CHANGED, this.getStackInfo());
  }

  #assertCommand(cmd) {
    if (!cmd || typeof cmd.execute !== 'function' || typeof cmd.undo !== 'function') {
      throw new TypeError('Command must implement execute() and undo()');
    }
  }
}
