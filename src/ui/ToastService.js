import { EVENTS } from '../config/constants.js';
import { Component } from './Component.js';
import { h } from './dom.js';

/**
 * Accessible ARIA live-region toast notification stack.
 */
export class ToastService extends Component {
  #eventBus;
  #container = null;
  #timers = new Set();

  constructor({ eventBus }) {
    super();
    this.#eventBus = eventBus;
  }

  mount() {
    this.#container = document.getElementById('toast-container');
    if (!this.#container) {
      this.#container = h('div', {
        id: 'toast-container',
        role: 'status',
        'aria-live': 'polite',
        'aria-atomic': 'false',
      });
      document.body.appendChild(this.#container);
    }

    this.track(
      this.#eventBus.on(EVENTS.TOAST, ({ message, type = 'info', durationMs = 2400 } = {}) => {
        if (message) this.show(message, type, durationMs);
      })
    );
  }

  show(message, type = 'info', durationMs = 2400) {
    if (!this.#container) return;

    const item = h('div', { className: `toast-item ${type}` }, [message]);
    this.#container.appendChild(item);

    requestAnimationFrame(() => {
      item.classList.add('show');
    });

    const timer = setTimeout(() => {
      this.#timers.delete(timer);
      item.classList.remove('show');
      setTimeout(() => item.remove(), 220);
    }, durationMs);

    this.#timers.add(timer);
  }

  destroy() {
    for (const timer of this.#timers) {
      clearTimeout(timer);
    }
    this.#timers.clear();
    super.destroy();
  }
}
