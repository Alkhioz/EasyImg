/**
 * Base UI Component managing tracked DOM listeners and Store/EventBus disposables.
 */
export class Component {
  #cleanups = [];

  /**
   * Registers a DOM event listener that is automatically removed on destroy().
   * @param {EventTarget} target
   * @param {string} event
   * @param {EventListenerOrEventListenerObject} handler
   * @param {AddEventListenerOptions | boolean} [options]
   */
  on(target, event, handler, options) {
    if (!target) return;
    target.addEventListener(event, handler, options);
    this.#cleanups.push(() => target.removeEventListener(event, handler, options));
  }

  /**
   * Tracks an arbitrary unsubscribe/cleanup callback.
   * @param {() => void} unsubscribe
   */
  track(unsubscribe) {
    if (typeof unsubscribe === 'function') {
      this.#cleanups.push(unsubscribe);
    }
  }

  mount() {}

  destroy() {
    while (this.#cleanups.length > 0) {
      const fn = this.#cleanups.pop();
      fn();
    }
  }
}
