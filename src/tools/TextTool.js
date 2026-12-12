import { AddLayerCommand } from '../domain/commands/index.js';
import { BaseTool } from './BaseTool.js';

export class TextTool extends BaseTool {
  #store;
  #layerFactory;
  #commandManager;
  #switchTool;

  constructor({ store, layerFactory, commandManager, switchTool }) {
    super('text', 'Text');
    this.#store = store;
    this.#layerFactory = layerFactory;
    this.#commandManager = commandManager;
    this.#switchTool = switchTool;
  }

  onActivate() {
    const { width, height } = this.#store.getCanvasSize();
    const layer = this.#layerFactory.createText('Text', {
      canvasWidth: width,
      canvasHeight: height,
    });
    this.#commandManager.execute(new AddLayerCommand(this.#store, layer, 'Add Text'));
    this.#switchTool('select');
  }
}
