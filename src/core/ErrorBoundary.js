import { EVENTS } from '../config/constants.js';

/**
 * Captures global runtime errors and provides safe execution wrappers.
 */
export class ErrorBoundary {
  #logger;
  #eventBus;
  #onError;
  #onRejection;
  #installed = false;

  /**
   * @param {{ logger: import('./Logger.js').Logger, eventBus: import('./EventBus.js').EventBus }} deps
   */
  constructor({ logger, eventBus }) {
    this.#logger = logger;
    this.#eventBus = eventBus;

    this.#onError = (event) => {
      const err = event?.error || new Error(event?.message || 'Unexpected application error');
      this.capture(err, 'window.error');
    };

    this.#onRejection = (event) => {
      const reason = event?.reason instanceof Error
        ? event.reason
        : new Error(String(event?.reason || 'Unhandled promise rejection'));
      this.capture(reason, 'window.unhandledrejection');
    };
  }

  install() {
    if (this.#installed || typeof window === 'undefined') return;
    window.addEventListener('error', this.#onError);
    window.addEventListener('unhandledrejection', this.#onRejection);
    this.#installed = true;
  }

  destroy() {
    if (!this.#installed || typeof window === 'undefined') return;
    window.removeEventListener('error', this.#onError);
    window.removeEventListener('unhandledrejection', this.#onRejection);
    this.#installed = false;
  }

  /**
   * Logs and reports an unexpected error without crashing the UI.
   * @param {unknown} error
   * @param {string} [context]
   * @param {string} [userMessage]
   */
  capture(error, context = 'runtime', userMessage = 'Something went wrong — action could not complete') {
    this.#logger.error(context, error instanceof Error ? error.message : String(error), error);
    this.#eventBus.emit(EVENTS.ERROR_CAPTURED, { error, context });
    this.#eventBus.emit(EVENTS.TOAST, { message: userMessage, type: 'error' });
  }

  /**
   * Wraps a synchronous callback with error capture.
   * @template {(...args: any[]) => any} T
   * @param {T} fn
   * @param {string} [context]
   * @param {string} [userMessage]
   * @returns {T}
   */
  guard(fn, context = 'sync', userMessage) {
    return /** @type {T} */ ((...args) => {
      try {
        return fn(...args);
      } catch (err) {
        this.capture(err, context, userMessage);
        return undefined;
      }
    });
  }

  /**
   * Wraps an async callback with error capture.
   * @template {(...args: any[]) => Promise<any>} T
   * @param {T} fn
   * @param {string} [context]
   * @param {string} [userMessage]
   * @returns {T}
   */
  guardAsync(fn, context = 'async', userMessage) {
    return /** @type {T} */ (async (...args) => {
      try {
        return await fn(...args);
      } catch (err) {
        this.capture(err, context, userMessage);
        return undefined;
      }
    });
  }
}
