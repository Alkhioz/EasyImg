/**
 * Pub/Sub Mediator for decoupled cross-module communication.
 */
export class EventBus {
  #listeners = new Map();

  /**
   * Subscribes to an event and returns an unsubscribe function.
   * @param {string} event
   * @param {(payload: any) => void} handler
   * @returns {() => void}
   */
  on(event, handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('Event handler must be a function');
    }
    let set = this.#listeners.get(event);
    if (!set) {
      set = new Set();
      this.#listeners.set(event, set);
    }
    set.add(handler);
    return () => this.off(event, handler);
  }

  /**
   * Subscribes to an event for a single invocation.
   * @param {string} event
   * @param {(payload: any) => void} handler
   * @returns {() => void}
   */
  once(event, handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('Event handler must be a function');
    }
    let unsubscribe = () => {};
    const wrapped = (payload) => {
      unsubscribe();
      handler(payload);
    };
    unsubscribe = this.on(event, wrapped);
    return unsubscribe;
  }

  /**
   * Removes an event handler.
   * @param {string} event
   * @param {(payload: any) => void} handler
   */
  off(event, handler) {
    const set = this.#listeners.get(event);
    if (!set) return;
    set.delete(handler);
    if (set.size === 0) {
      this.#listeners.delete(event);
    }
  }

  /**
   * Emits an event to all registered listeners using a snapshot copy.
   * @param {string} event
   * @param {any} [payload]
   */
  emit(event, payload) {
    const set = this.#listeners.get(event);
    if (!set || set.size === 0) return;
    for (const handler of [...set]) {
      handler(payload);
    }
  }

  /**
   * Clears all listeners (or listeners for a specific event).
   * @param {string} [event]
   */
  clear(event) {
    if (event !== undefined) {
      this.#listeners.delete(event);
    } else {
      this.#listeners.clear();
    }
  }
}
