/**
 * Unified Canvas 2D compositor shared by both live viewport and ExportService.
 */
export class CanvasRenderer {
  #registry;

  /**
   * @param {{ layerRenderers: import('./LayerRenderers.js').LayerRendererRegistry }} deps
   */
  constructor({ layerRenderers }) {
    this.#registry = layerRenderers;
  }

  /**
   * Renders the full document state onto the provided 2D context.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ width: number, height: number, layers: Array<object> }} documentState
   */
  render(ctx, documentState) {
    const { width, height, layers } = documentState;
    ctx.clearRect(0, 0, width, height);

    for (const layer of layers) {
      if (!layer.visible) continue;
      ctx.save();
      ctx.globalAlpha = layer.opacity ?? 1;
      this.#registry.render(ctx, layer);
      ctx.restore();
    }
  }
}
