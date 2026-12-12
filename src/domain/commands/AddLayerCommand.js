export class AddLayerCommand {
  #store;
  #layer;
  #index;
  #prevSelection;

  constructor(store, layer, { index, label } = {}) {
    this.#store = store;
    this.#layer = layer;
    this.#index = index;
    this.label = label || `Add ${layer.name}`;
  }

  execute() {
    this.#prevSelection = this.#store.getSelectedId();
    this.#store.addLayer(this.#layer, this.#index);
    this.#store.setSelection(this.#layer.id);
  }

  undo() {
    this.#store.removeLayer(this.#layer.id);
    if (this.#prevSelection !== null && this.#store.getLayerById(this.#prevSelection)) {
      this.#store.setSelection(this.#prevSelection);
    }
  }
}
