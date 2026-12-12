import { h } from './dom.js';

/**
 * Accessible, non-blocking modal dialog service replacing native window.prompt().
 */
export class ModalService {
  #activeBackdrop = null;
  #activeResolve = null;
  #previouslyFocused = null;
  #keyHandler = null;

  isOpen() {
    return this.#activeBackdrop !== null;
  }

  /**
   * Opens a non-blocking text prompt modal and resolves to the entered string or null on cancel.
   * @param {{ title?: string, label?: string, initialValue?: string, confirmText?: string }} [options]
   * @returns {Promise<string | null>}
   */
  promptText({
    title = 'Edit Text',
    label = 'Text content',
    initialValue = '',
    confirmText = 'Apply',
  } = {}) {
    if (this.isOpen()) {
      this.#close(null);
    }

    this.#previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

    return new Promise((resolve) => {
      this.#activeResolve = resolve;

      const input = h('input', {
        type: 'text',
        className: 'prop-input modal-input',
        value: initialValue,
        'aria-label': label,
      });

      const titleId = `modal-title-${Date.now()}`;
      const btnCancel = h('button', {
        type: 'button',
        className: 'btn-ghost',
        onClick: () => this.#close(null),
      }, ['Cancel']);

      const btnConfirm = h('button', {
        type: 'submit',
        className: 'btn-primary',
      }, [confirmText]);

      const form = h('form', {
        className: 'modal-form',
        onSubmit: (e) => {
          e.preventDefault();
          this.#close(input.value);
        },
      }, [
        h('label', { className: 'modal-label' }, [label]),
        input,
        h('div', { className: 'modal-actions' }, [btnCancel, btnConfirm]),
      ]);

      const dialog = h('div', {
        className: 'modal-dialog',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': titleId,
        onClick: (e) => e.stopPropagation(),
      }, [
        h('div', { className: 'modal-header' }, [
          h('h2', { id: titleId, className: 'modal-title' }, [title]),
        ]),
        form,
      ]);

      const backdrop = h('div', {
        className: 'modal-backdrop',
        onClick: () => this.#close(null),
      }, [dialog]);

      this.#keyHandler = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.#close(null);
        }
      };

      document.addEventListener('keydown', this.#keyHandler);
      document.body.appendChild(backdrop);
      this.#activeBackdrop = backdrop;

      requestAnimationFrame(() => {
        input.focus();
        input.select();
      });
    });
  }

  #close(result) {
    if (!this.#activeBackdrop) return;
    if (this.#keyHandler) {
      document.removeEventListener('keydown', this.#keyHandler);
      this.#keyHandler = null;
    }
    this.#activeBackdrop.remove();
    this.#activeBackdrop = null;

    const resolve = this.#activeResolve;
    this.#activeResolve = null;

    if (this.#previouslyFocused && typeof this.#previouslyFocused.focus === 'function') {
      this.#previouslyFocused.focus();
    }
    this.#previouslyFocused = null;

    resolve?.(result);
  }
}
