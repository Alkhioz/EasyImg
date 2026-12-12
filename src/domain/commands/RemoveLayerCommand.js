export class RemoveLayerCommand {
  #store;
  #layerId;
  #removedLayer = null;
  #removedIndex = -1;

  constructor(store, layerId, label) {
    this.#store = store;
    this.#layerId = layerId;
    const existing = store.getLayerById(layerId);
    this.label = label || (existing ? `Delete ${existing.name}` : 'Delete Layer');
  }

  execute() {
    const result = this.#store.removeLayer(this.#layerId);
    if (result) {
      this.#removedLayer = result.layer;
      this.#removedIndex = result.index;
    }
  }

  undo() {
    if (!this.#removedLayer) return;
    this.#store.addLayer(this.#removedLayer, this.#removedIndex);
    this.#store.setSelection(this.#removedLayer.id);
  }
}
