export class ResizeCanvasCommand {
  #store;
  #prevSize;
  #nextSize;

  constructor(store, prevSize, nextSize, label = 'Resize Canvas') {
    this.#store = store;
    this.#prevSize = { width: prevSize.width, height: prevSize.height };
    this.#nextSize = { width: nextSize.width, height: nextSize.height };
    this.label = label;
  }

  execute() {
    this.#store.setCanvasSize(this.#nextSize.width, this.#nextSize.height);
  }

  undo() {
    this.#store.setCanvasSize(this.#prevSize.width, this.#prevSize.height);
  }
}
