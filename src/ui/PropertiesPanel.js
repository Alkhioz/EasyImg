import { AVAILABLE_FONTS, EVENTS } from '../config/constants.js';
import { AddLayerCommand, UpdateLayerCommand } from '../domain/commands/index.js';
import { Component } from './Component.js';
import { clearChildren, h } from './dom.js';

/**
 * Strategy-based Layer Inspector with focus-preserving in-place updates
 * and accurate live-preview + single-entry undo commits.
 */
export class PropertiesPanel extends Component {
  #store;
  #commandManager;
  #toolManager;
  #layerFactory;
  #modalService;
  #eventBus;

  #container;
  #renderedKey = null;
  #syncCallbacks = [];

  constructor({
    store,
    commandManager,
    toolManager,
    layerFactory,
    modalService,
    eventBus,
  }) {
    super();
    this.#store = store;
    this.#commandManager = commandManager;
    this.#toolManager = toolManager;
    this.#layerFactory = layerFactory;
    this.#modalService = modalService;
    this.#eventBus = eventBus;
  }

  mount() {
    this.#container = document.getElementById('props-content');

    this.track(this.#store.subscribe('selection', () => this.#renderOrSync(true)));
    this.track(this.#store.subscribe('layers', () => this.#renderOrSync(false)));
    this.track(
      this.#eventBus.on(EVENTS.TEXT_EDIT_REQUESTED, ({ layerId }) => {
        this.#openTextModal(layerId);
      })
    );

    this.#renderOrSync(true);
  }

  async #openTextModal(layerId) {
    const layer = this.#store.getLayerById(layerId);
    if (!layer || layer.type !== 'text') return;

    const nextText = await this.#modalService.promptText({
      title: 'Edit Text Layer',
      label: 'Meme text',
      initialValue: layer.text,
      confirmText: 'Update',
    });

    if (nextText !== null && nextText !== layer.text) {
      this.#commandManager.execute(
        UpdateLayerCommand.fromLayer(this.#store, layer.id, { text: nextText }, 'Edit Text')
      );
    }
  }

  #renderOrSync(forceRebuild) {
    if (!this.#container) return;
    const layer = this.#store.getSelectedLayer();

    if (!layer) {
      this.#renderedKey = null;
      this.#syncCallbacks = [];
      clearChildren(this.#container);
      this.#container.appendChild(
        h('div', { className: 'prop-hint' }, ['Select a layer to edit its properties.'])
      );
      return;
    }

    const key = layer.type === 'image'
      ? `${layer.id}:image:${Boolean(layer.mask)}:${Boolean(layer.crop)}`
      : `${layer.id}:text`;

    if (!forceRebuild && this.#renderedKey === key) {
      for (const sync of this.#syncCallbacks) {
        sync(layer);
      }
      return;
    }

    this.#renderedKey = key;
    this.#syncCallbacks = [];
    clearChildren(this.#container);

    if (layer.type === 'image') {
      this.#buildImageInspector(layer);
    } else if (layer.type === 'text') {
      this.#buildTextInspector(layer);
    }
  }

  #buildImageInspector(layer) {
    this.#container.appendChild(
      h('div', { className: 'prop-section-title' }, ['Transform'])
    );

    this.#container.appendChild(
      this.#propRow('X', this.#liveNumInput(layer.id, 'x', -9999, 9999, 1, 'Move X'))
    );
    this.#container.appendChild(
      this.#propRow('Y', this.#liveNumInput(layer.id, 'y', -9999, 9999, 1, 'Move Y'))
    );
    this.#container.appendChild(
      this.#propRow('W', this.#liveNumInput(layer.id, 'w', 1, 9999, 1, 'Resize Width'))
    );
    this.#container.appendChild(
      this.#propRow('H', this.#liveNumInput(layer.id, 'h', 1, 9999, 1, 'Resize Height'))
    );
    this.#container.appendChild(
      this.#propRow(
        'Rot°',
        this.#liveNumInput(layer.id, 'rotation', -360, 360, 1, 'Rotate Layer', {
          toDisplay: (rad) => Math.round((rad * 180) / Math.PI),
          fromDisplay: (deg) => (deg * Math.PI) / 180,
        })
      )
    );
    this.#container.appendChild(
      this.#propRow(
        'Opacity',
        this.#liveNumInput(layer.id, 'opacity', 0, 100, 1, 'Change Opacity', {
          toDisplay: (op) => Math.round(op * 100),
          fromDisplay: (pct) => Math.max(0, Math.min(1, pct / 100)),
        })
      )
    );

    this.#container.appendChild(
      h('div', { className: 'prop-section-title' }, ['Actions'])
    );

    const flipRow = h('div', { style: { display: 'flex', gap: '6px' } }, [
      h('button', {
        type: 'button',
        className: 'btn-full',
        style: { flex: '1' },
        onClick: () => {
          const cur = this.#store.getLayerById(layer.id);
          if (!cur) return;
          this.#commandManager.execute(
            UpdateLayerCommand.fromLayer(this.#store, cur.id, { flipH: !cur.flipH }, 'Flip Horizontal')
          );
        },
      }, ['↔ Flip H']),
      h('button', {
        type: 'button',
        className: 'btn-full',
        style: { flex: '1' },
        onClick: () => {
          const cur = this.#store.getLayerById(layer.id);
          if (!cur) return;
          this.#commandManager.execute(
            UpdateLayerCommand.fromLayer(this.#store, cur.id, { flipV: !cur.flipV }, 'Flip Vertical')
          );
        },
      }, ['↕ Flip V']),
    ]);
    this.#container.appendChild(flipRow);

    this.#container.appendChild(
      h('button', {
        type: 'button',
        className: 'btn-full',
        onClick: () => this.#toolManager.setTool('crop'),
      }, ['✂ Crop Image'])
    );
    this.#container.appendChild(
      h('button', {
        type: 'button',
        className: 'btn-full',
        onClick: () => this.#toolManager.setTool('pen'),
      }, ['⬡ Draw Mask'])
    );
    this.#container.appendChild(
      h('button', {
        type: 'button',
        className: 'btn-full',
        onClick: () => this.#duplicateLayer(layer.id),
      }, ['⧉ Duplicate Layer'])
    );

    if (layer.mask) {
      this.#container.appendChild(
        h('button', {
          type: 'button',
          className: 'btn-full danger',
          onClick: () => {
            this.#commandManager.execute(
              UpdateLayerCommand.fromLayer(this.#store, layer.id, { mask: null }, 'Clear Mask')
            );
          },
        }, ['✕ Clear Mask'])
      );
    }

    if (layer.crop) {
      this.#container.appendChild(
        h('button', {
          type: 'button',
          className: 'btn-full danger',
          onClick: () => {
            this.#commandManager.execute(
              UpdateLayerCommand.fromLayer(this.#store, layer.id, { crop: null }, 'Reset Crop')
            );
          },
        }, ['✕ Reset Crop'])
      );
    }
  }

  #buildTextInspector(layer) {
    this.#container.appendChild(
      h('div', { className: 'prop-section-title' }, ['Text'])
    );

    this.#container.appendChild(this.#liveTextInput(layer.id));

    const fontSel = h(
      'select',
      {
        className: 'prop-select',
        onChange: () => {
          this.#commandManager.execute(
            UpdateLayerCommand.fromLayer(this.#store, layer.id, { fontFamily: fontSel.value }, 'Change Font')
          );
        },
      },
      AVAILABLE_FONTS.map((f) => h('option', { value: f, selected: f === layer.fontFamily }, [f]))
    );
    this.#syncCallbacks.push((cur) => {
      if (document.activeElement !== fontSel) {
        fontSel.value = cur.fontFamily;
      }
    });
    this.#container.appendChild(this.#propRow('Font', fontSel));

    this.#container.appendChild(
      this.#propRow('Size', this.#liveNumInput(layer.id, 'fontSize', 8, 999, 1, 'Change Font Size'))
    );

    const fillPick = this.#liveColorInput(layer.id, 'color', 'Change Text Color');
    const strokePick = this.#liveColorInput(layer.id, 'stroke', 'Change Stroke Color');
    this.#container.appendChild(
      this.#propRow(
        'Fill / Stroke',
        h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, [
          fillPick,
          h('span', { style: { color: 'var(--text-muted)' } }, ['/']),
          strokePick,
        ])
      )
    );

    this.#container.appendChild(
      this.#propRow('Stroke W', this.#liveNumInput(layer.id, 'strokeWidth', 0, 30, 0.5, 'Change Stroke Width'))
    );
    this.#container.appendChild(
      this.#propRow(
        'Opacity',
        this.#liveNumInput(layer.id, 'opacity', 0, 100, 1, 'Change Opacity', {
          toDisplay: (op) => Math.round(op * 100),
          fromDisplay: (pct) => Math.max(0, Math.min(1, pct / 100)),
        })
      )
    );

    this.#container.appendChild(
      h('div', { className: 'prop-section-title' }, ['Transform'])
    );
    this.#container.appendChild(
      this.#propRow('X', this.#liveNumInput(layer.id, 'x', -9999, 9999, 1, 'Move X'))
    );
    this.#container.appendChild(
      this.#propRow('Y', this.#liveNumInput(layer.id, 'y', -9999, 9999, 1, 'Move Y'))
    );
    this.#container.appendChild(
      this.#propRow(
        'Rot°',
        this.#liveNumInput(layer.id, 'rotation', -360, 360, 1, 'Rotate Text', {
          toDisplay: (rad) => Math.round((rad * 180) / Math.PI),
          fromDisplay: (deg) => (deg * Math.PI) / 180,
        })
      )
    );

    this.#container.appendChild(
      h('div', { className: 'prop-section-title' }, ['Actions'])
    );
    this.#container.appendChild(
      h('button', {
        type: 'button',
        className: 'btn-full',
        onClick: () => this.#duplicateLayer(layer.id),
      }, ['⧉ Duplicate Layer'])
    );
  }

  #propRow(label, control) {
    return h('div', { className: 'prop-row' }, [
      h('span', { className: 'prop-label' }, [label]),
      control,
    ]);
  }

  #liveNumInput(
    layerId,
    propKey,
    min,
    max,
    step,
    label,
    { toDisplay = (v) => Math.round(v * 100) / 100, fromDisplay = (v) => v } = {}
  ) {
    const initial = this.#store.getLayerById(layerId)?.[propKey] ?? 0;
    const inp = h('input', {
      type: 'number',
      className: 'prop-input prop-number',
      value: toDisplay(initial),
      min,
      max,
      step,
    });

    let origModelVal = null;

    const capture = () => {
      if (origModelVal === null) {
        origModelVal = this.#store.getLayerById(layerId)?.[propKey];
      }
    };

    const commit = () => {
      if (origModelVal === null) return;
      const num = parseFloat(inp.value);
      const prev = origModelVal;
      origModelVal = null;

      if (!Number.isFinite(num)) {
        const cur = this.#store.getLayerById(layerId);
        if (cur) inp.value = String(toDisplay(cur[propKey]));
        return;
      }

      const nextModelVal = fromDisplay(num);
      if (nextModelVal !== prev) {
        this.#store.updateLayer(layerId, { [propKey]: nextModelVal });
        this.#commandManager.pushExecuted(
          new UpdateLayerCommand(this.#store, layerId, { [propKey]: prev }, { [propKey]: nextModelVal }, label)
        );
      }
    };

    inp.addEventListener('focus', capture);
    inp.addEventListener('input', () => {
      capture();
      const num = parseFloat(inp.value);
      if (Number.isFinite(num)) {
        this.#store.updateLayer(layerId, { [propKey]: fromDisplay(num) });
      }
    });
    inp.addEventListener('change', commit);
    inp.addEventListener('blur', commit);

    this.#syncCallbacks.push((cur) => {
      if (document.activeElement !== inp) {
        inp.value = String(toDisplay(cur[propKey]));
      }
    });

    return inp;
  }

  #liveTextInput(layerId) {
    const initial = this.#store.getLayerById(layerId)?.text ?? '';
    const inp = h('input', {
      type: 'text',
      className: 'prop-input',
      value: initial,
      style: { width: '100%' },
      'aria-label': 'Text content',
    });

    let origText = null;
    const capture = () => {
      if (origText === null) {
        origText = this.#store.getLayerById(layerId)?.text ?? '';
      }
    };

    const commit = () => {
      if (origText === null) return;
      const prev = origText;
      origText = null;
      const next = inp.value;
      if (next !== prev) {
        this.#store.updateLayer(layerId, { text: next });
        this.#commandManager.pushExecuted(
          new UpdateLayerCommand(this.#store, layerId, { text: prev }, { text: next }, 'Edit Text')
        );
      }
    };

    inp.addEventListener('focus', capture);
    inp.addEventListener('input', () => {
      capture();
      this.#store.updateLayer(layerId, { text: inp.value });
    });
    inp.addEventListener('change', commit);
    inp.addEventListener('blur', commit);

    this.#syncCallbacks.push((cur) => {
      if (document.activeElement !== inp) {
        inp.value = cur.text;
      }
    });

    return inp;
  }

  #liveColorInput(layerId, propKey, label) {
    const initial = this.#store.getLayerById(layerId)?.[propKey] ?? '#ffffff';
    const inp = h('input', { type: 'color', value: initial });

    let origColor = null;
    const capture = () => {
      if (origColor === null) {
        origColor = this.#store.getLayerById(layerId)?.[propKey];
      }
    };

    const commit = () => {
      if (origColor === null) return;
      const prev = origColor;
      origColor = null;
      const next = inp.value;
      if (next !== prev) {
        this.#store.updateLayer(layerId, { [propKey]: next });
        this.#commandManager.pushExecuted(
          new UpdateLayerCommand(this.#store, layerId, { [propKey]: prev }, { [propKey]: next }, label)
        );
      }
    };

    inp.addEventListener('focus', capture);
    inp.addEventListener('click', capture);
    inp.addEventListener('input', () => {
      capture();
      this.#store.updateLayer(layerId, { [propKey]: inp.value });
    });
    inp.addEventListener('change', commit);
    inp.addEventListener('blur', commit);

    this.#syncCallbacks.push((cur) => {
      if (document.activeElement !== inp) {
        inp.value = cur[propKey];
      }
    });

    return inp;
  }

  #duplicateLayer(layerId) {
    const layer = this.#store.getLayerById(layerId);
    if (!layer) return;
    const copy = this.#layerFactory.clone(layer);
    this.#commandManager.execute(
      new AddLayerCommand(this.#store, copy, { label: `Duplicate ${layer.name}` })
    );
    this.#eventBus.emit(EVENTS.TOAST, { message: 'Layer duplicated ✓', type: 'success' });
  }
}
