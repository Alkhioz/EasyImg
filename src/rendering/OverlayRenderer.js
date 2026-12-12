import { LAYER_LIMITS } from '../config/constants.js';
import { getLayerBounds, getLocalOverlayGeometry } from '../domain/Geometry.js';

/**
 * Draws the rotated selection bounding box, resize handles, and rotation knob.
 * @param {CanvasRenderingContext2D} octx
 * @param {object} layer
 * @param {number} zoom
 * @param {CanvasRenderingContext2D | null} [measureCtx]
 */
export function drawSelectionBox(octx, layer, zoom = 1, measureCtx = null) {
  const bounds = getLayerBounds(layer, measureCtx);
  const geom = getLocalOverlayGeometry(bounds);
  const invZoom = 1 / Math.max(0.25, zoom);
  const hs = LAYER_LIMITS.handleSize * invZoom;

  octx.save();
  octx.translate(bounds.pivotX, bounds.pivotY);
  octx.rotate(layer.rotation || 0);

  // Selection outline
  octx.strokeStyle = '#7c3aed';
  octx.lineWidth = 1.5 * invZoom;
  octx.setLineDash([5 * invZoom, 3 * invZoom]);
  octx.strokeRect(geom.box.x, geom.box.y, geom.box.w, geom.box.h);
  octx.setLineDash([]);

  // Resize handles
  for (const [, hx, hy] of geom.handles) {
    octx.fillStyle = '#ffffff';
    octx.strokeStyle = '#7c3aed';
    octx.lineWidth = 1.5 * invZoom;
    octx.beginPath();
    octx.rect(hx - hs / 2, hy - hs / 2, hs, hs);
    octx.fill();
    octx.stroke();
  }

  // Rotation stem & knob
  octx.beginPath();
  octx.moveTo(geom.rotate.x, geom.rotate.stemY);
  octx.lineTo(geom.rotate.x, geom.rotate.y);
  octx.strokeStyle = '#7c3aed';
  octx.lineWidth = 1 * invZoom;
  octx.stroke();

  octx.beginPath();
  octx.arc(geom.rotate.x, geom.rotate.y, 5 * invZoom, 0, Math.PI * 2);
  octx.fillStyle = '#9d5cf6';
  octx.fill();

  octx.restore();
}

/**
 * Coordinates overlay canvas rendering by delegating to the active tool.
 */
export class OverlayRenderer {
  #toolManager;
  #store;

  constructor({ toolManager, store }) {
    this.#toolManager = toolManager;
    this.#store = store;
  }

  render(octx, measureCtx = null) {
    const { width, height } = this.#store.getCanvasSize();
    octx.clearRect(0, 0, width, height);
    this.#toolManager.renderOverlay(octx, {
      store: this.#store,
      measureCtx,
      drawSelectionBox,
    });
  }
}
