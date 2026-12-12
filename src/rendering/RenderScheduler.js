/**
 * requestAnimationFrame dirty-flag scheduler separating main canvas and overlay repaints.
 */
export class RenderScheduler {
  #onRenderMain;
  #onRenderOverlay;
  #mainDirty = false;
  #overlayDirty = false;
  #rafId = null;

  constructor({ onRenderMain, onRenderOverlay }) {
    this.#onRenderMain = onRenderMain;
    this.#onRenderOverlay = onRenderOverlay;
  }

  invalidateMain() {
    this.#mainDirty = true;
    this.#overlayDirty = true;
    this.#schedule();
  }

  invalidateOverlay() {
    this.#overlayDirty = true;
    this.#schedule();
  }

  flushNow() {
    if (this.#rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.#rafId);
      this.#rafId = null;
    }
    this.#flush();
  }

  destroy() {
    if (this.#rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.#rafId);
    }
    this.#rafId = null;
    this.#mainDirty = false;
    this.#overlayDirty = false;
  }

  #schedule() {
    if (this.#rafId !== null) return;
    if (typeof requestAnimationFrame !== 'function') {
      this.#flush();
      return;
    }
    this.#rafId = requestAnimationFrame(() => {
      this.#rafId = null;
      this.#flush();
    });
  }

  #flush() {
    const drawMain = this.#mainDirty;
    const drawOverlay = this.#overlayDirty;
    this.#mainDirty = false;
    this.#overlayDirty = false;

    if (drawMain) {
      this.#onRenderMain?.();
    }
    if (drawOverlay) {
      this.#onRenderOverlay?.();
    }
  }
}
