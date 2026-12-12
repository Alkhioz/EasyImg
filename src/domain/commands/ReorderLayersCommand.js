export class ReorderLayersCommand {
  #store;
  #newOrderIds;
  #prevOrderIds = [];

  constructor(store, newOrderIds, label = 'Reorder Layers') {
    this.#store = store;
    this.#newOrderIds = [...newOrderIds];
    this.label = label;
  }

  execute() {
    this.#prevOrderIds = this.#store.getLayers().map((l) => l.id);
    this.#store.reorderLayers(this.#newOrderIds);
  }

  undo() {
    this.#store.reorderLayers(this.#prevOrderIds);
  }
}
