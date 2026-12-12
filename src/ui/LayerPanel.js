import {
  RemoveLayerCommand,
  ReorderLayersCommand,
  UpdateLayerCommand,
} from '../domain/commands/index.js';
import { Component } from './Component.js';
import { clearChildren, h } from './dom.js';

/**
 * Layer stack panel with XSS-safe DOM rendering, visibility toggle,
 * drag-and-drop reordering, and inline double-click renaming.
 */
export class LayerPanel extends Component {
  #store;
  #commandManager;

  #listEl;
  #deleteBtn;
  #dragSrcIndex = null;
  #dragSourceEl = null;

  constructor({ store, commandManager }) {
    super();
    this.#store = store;
    this.#commandManager = commandManager;
  }

  mount() {
    this.#listEl = document.getElementById('layer-list');
    this.#deleteBtn = document.getElementById('btn-delete-layer');

    this.on(this.#deleteBtn, 'click', () => {
      const selectedId = this.#store.getSelectedId();
      if (selectedId !== null) {
        this.#commandManager.execute(new RemoveLayerCommand(this.#store, selectedId));
      }
    });

    this.track(this.#store.subscribe('layers', () => this.#renderList()));
    this.track(this.#store.subscribe('selection', () => this.#syncSelection()));

    this.#renderList();
  }

  #renderList() {
    if (!this.#listEl) return;
    clearChildren(this.#listEl);

    const layers = this.#store.getLayers();
    const selectedId = this.#store.getSelectedId();

    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i];
      const item = this.#buildLayerItem(layer, layer.id === selectedId);
      this.#listEl.appendChild(item);
    }

    this.#syncDeleteButton();
  }

  #buildLayerItem(layer, isSelected) {
    const thumbCanvas = h('canvas', { width: 64, height: 48 });
    this.#drawThumbnail(thumbCanvas, layer);

    const nameEl = h('div', {
      className: 'layer-name',
      title: 'Double-click to rename',
    }, [layer.name]);

    nameEl.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      this.#beginInlineRename(nameEl, layer);
    });

    const visBtn = h('button', {
      type: 'button',
      className: `layer-vis${layer.visible ? '' : ' hidden'}`,
      'aria-label': layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`,
      title: layer.visible ? 'Hide layer' : 'Show layer',
      onClick: (e) => {
        e.stopPropagation();
        this.#commandManager.execute(
          UpdateLayerCommand.fromLayer(
            this.#store,
            layer.id,
            { visible: !layer.visible },
            layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`
          )
        );
      },
    }, [layer.visible ? '👁' : '○']);

    const li = h('li', {
      className: `layer-item${isSelected ? ' selected' : ''}`,
      draggable: true,
      dataset: { id: layer.id },
      onClick: () => this.#store.setSelection(layer.id),
    }, [
      h('div', { className: 'layer-thumb' }, [thumbCanvas]),
      h('div', { className: 'layer-info' }, [
        nameEl,
        h('div', { className: 'layer-type' }, [layer.type]),
      ]),
      visBtn,
    ]);

    this.#attachDragHandlers(li);
    return li;
  }

  #attachDragHandlers(li) {
    li.addEventListener('dragstart', () => {
      this.#dragSourceEl = li;
      this.#dragSrcIndex = [...this.#listEl.children].indexOf(li);
      li.style.opacity = '0.5';
    });

    li.addEventListener('dragend', () => {
      li.style.opacity = '';
      this.#dragSourceEl = null;
      this.#dragSrcIndex = null;
      for (const child of this.#listEl.children) {
        child.classList.remove('drag-target');
      }
    });

    li.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (this.#dragSourceEl && this.#dragSourceEl !== li) {
        li.classList.add('drag-target');
      }
    });

    li.addEventListener('dragleave', () => {
      li.classList.remove('drag-target');
    });

    li.addEventListener('drop', (e) => {
      e.preventDefault();
      li.classList.remove('drag-target');
      if (!this.#dragSourceEl || this.#dragSourceEl === li) return;

      const destIdx = [...this.#listEl.children].indexOf(li);
      const reversed = [...this.#store.getLayers()].reverse();
      const [moved] = reversed.splice(this.#dragSrcIndex, 1);
      reversed.splice(destIdx, 0, moved);
      const nextOrderIds = reversed.reverse().map((l) => l.id);

      this.#commandManager.execute(new ReorderLayersCommand(this.#store, nextOrderIds));
    });
  }

  #beginInlineRename(nameEl, layer) {
    const input = h('input', {
      type: 'text',
      className: 'layer-name-input',
      value: layer.name,
      'aria-label': 'Layer name',
    });

    let finished = false;
    const finish = (commit) => {
      if (finished) return;
      finished = true;
      const nextName = input.value.trim();
      if (commit && nextName && nextName !== layer.name) {
        this.#commandManager.execute(
          UpdateLayerCommand.fromLayer(this.#store, layer.id, { name: nextName }, 'Rename Layer')
        );
      } else {
        this.#renderList();
      }
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (e) => e.stopPropagation());

    nameEl.replaceWith(input);
    input.focus();
    input.select();
  }

  #drawThumbnail(canvas, layer) {
    const tctx = canvas.getContext('2d');
    if (!tctx) return;
    tctx.clearRect(0, 0, 64, 48);

    if (layer.type === 'image' && layer.img) {
      if (layer.crop) {
        const c = layer.crop;
        const iw = layer.img.naturalWidth || layer.img.width;
        const ih = layer.img.naturalHeight || layer.img.height;
        tctx.drawImage(layer.img, c.x * iw, c.y * ih, c.w * iw, c.h * ih, 0, 0, 64, 48);
      } else {
        tctx.drawImage(layer.img, 0, 0, 64, 48);
      }
    } else if (layer.type === 'text') {
      tctx.fillStyle = '#000000';
      tctx.fillRect(0, 0, 64, 48);
      tctx.fillStyle = layer.color || '#ffffff';
      tctx.font = '14px Impact, sans-serif';
      tctx.textAlign = 'center';
      tctx.textBaseline = 'middle';
      tctx.fillText(String(layer.text || '').substring(0, 6), 32, 24);
    }
  }

  #syncSelection() {
    if (!this.#listEl) return;
    const selectedId = this.#store.getSelectedId();
    for (const item of this.#listEl.children) {
      item.classList.toggle('selected', Number(item.dataset.id) === selectedId);
    }
    this.#syncDeleteButton();
  }

  #syncDeleteButton() {
    if (this.#deleteBtn) {
      this.#deleteBtn.disabled = this.#store.getSelectedId() === null;
    }
  }
}
