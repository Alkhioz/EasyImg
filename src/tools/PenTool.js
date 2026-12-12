import { EVENTS, LAYER_LIMITS } from '../config/constants.js';
import {
  buildBezierPath,
  distance,
  layerNormalizedToWorld,
  worldToLayerNormalized,
} from '../domain/Geometry.js';
import { UpdateLayerCommand } from '../domain/commands/index.js';
import { BaseTool } from './BaseTool.js';

export class PenTool extends BaseTool {
  #store;
  #commandManager;
  #eventBus;
  #switchTool;

  #points = [];
  #closed = false;
  #isDraggingHandle = false;
  #hoverPt = null;

  constructor({ store, commandManager, eventBus, switchTool }) {
    super('pen', 'Pen Mask');
    this.#store = store;
    this.#commandManager = commandManager;
    this.#eventBus = eventBus;
    this.#switchTool = switchTool;
  }

  onDeactivate() {
    this.#reset();
  }

  getPoints() {
    return this.#points;
  }

  onPointerDown(pt) {
    const layer = this.#store.getSelectedLayer();
    if (!layer || layer.type !== 'image') {
      this.#eventBus.emit(EVENTS.TOAST, { message: 'Select an image layer first', type: 'error' });
      return;
    }

    if (this.#points.length >= 3) {
      const firstWorld = layerNormalizedToWorld(this.#points[0], layer, { accountForFlip: true });
      const closeDist = LAYER_LIMITS.penCloseThreshold / Math.max(0.25, this.#store.getZoom());
      if (distance(pt, firstWorld) < closeDist) {
        this.#closed = true;
        this.applyMask();
        return;
      }
    }

    const npt = worldToLayerNormalized(pt, layer, { accountForFlip: true });
    this.#points.push({ x: npt.x, y: npt.y });
    this.#isDraggingHandle = true;
  }

  onPointerMove(pt) {
    this.#hoverPt = pt;
    if (!this.#isDraggingHandle || this.#points.length === 0) return;

    const layer = this.#store.getSelectedLayer();
    if (!layer || layer.type !== 'image') return;

    const npt = worldToLayerNormalized(pt, layer, { accountForFlip: true });
    const anchor = this.#points[this.#points.length - 1];
    const dx = npt.x - anchor.x;
    const dy = npt.y - anchor.y;

    // Require a small pull before converting corner into symmetric Bezier point
    if (Math.hypot(dx * layer.w, dy * layer.h) >= 4) {
      anchor.cp2x = anchor.x + dx;
      anchor.cp2y = anchor.y + dy;
      anchor.cp1x = anchor.x - dx;
      anchor.cp1y = anchor.y - dy;
    }
  }

  onPointerUp() {
    this.#isDraggingHandle = false;
  }

  onContextMenu() {
    if (this.#points.length > 0) {
      this.#points.pop();
    }
  }

  onKeyDown(event) {
    if (event.key === 'Enter') {
      this.applyMask();
      return true;
    }
    if (event.key === 'Escape') {
      this.#reset();
      this.#switchTool('select');
      return true;
    }
    return false;
  }

  getCursor() {
    return 'crosshair';
  }

  applyMask() {
    const layer = this.#store.getSelectedLayer();
    if (!layer || layer.type !== 'image' || this.#points.length < 3) return false;

    const maskCopy = this.#points.map((pt) => ({ ...pt }));
    const cmd = UpdateLayerCommand.fromLayer(this.#store, layer.id, { mask: maskCopy }, 'Apply Mask');
    this.#commandManager.execute(cmd);
    this.#reset();
    this.#switchTool('select');
    this.#eventBus.emit(EVENTS.TOAST, { message: 'Mask applied ✓', type: 'success' });
    return true;
  }

  renderOverlay(octx, { store }) {
    const layer = store.getSelectedLayer();
    if (!layer || layer.type !== 'image' || this.#points.length === 0) return;

    const invZoom = 1 / Math.max(0.25, store.getZoom());

    octx.save();
    octx.translate(layer.x + layer.w / 2, layer.y + layer.h / 2);
    octx.rotate(layer.rotation || 0);
    octx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
    octx.translate(-layer.w / 2, -layer.h / 2);

    // Path
    octx.beginPath();
    buildBezierPath(octx, this.#points, layer.w, layer.h, { close: this.#closed });
    if (this.#closed) {
      octx.fillStyle = 'rgba(124, 58, 237, 0.15)';
      octx.fill();
    }
    octx.strokeStyle = '#7c3aed';
    octx.lineWidth = 1.5 * invZoom;
    octx.setLineDash([4 * invZoom, 2 * invZoom]);
    octx.stroke();
    octx.setLineDash([]);

    // Rubber-band preview to cursor
    if (!this.#closed && !this.#isDraggingHandle && this.#hoverPt) {
      const hoverNorm = worldToLayerNormalized(this.#hoverPt, layer, { accountForFlip: true });
      const last = this.#points[this.#points.length - 1];
      octx.beginPath();
      octx.moveTo(last.x * layer.w, last.y * layer.h);
      octx.lineTo(hoverNorm.x * layer.w, hoverNorm.y * layer.h);
      octx.strokeStyle = 'rgba(157, 92, 246, 0.55)';
      octx.lineWidth = 1 * invZoom;
      octx.setLineDash([3 * invZoom, 3 * invZoom]);
      octx.stroke();
      octx.setLineDash([]);
    }

    // Anchors and control handles
    for (let i = 0; i < this.#points.length; i++) {
      const p = this.#points[i];
      const px = p.x * layer.w;
      const py = p.y * layer.h;

      if (p.cp1x !== undefined || p.cp2x !== undefined) {
        octx.strokeStyle = 'rgba(157, 92, 246, 0.6)';
        octx.lineWidth = 1 * invZoom;
        octx.setLineDash([2 * invZoom, 2 * invZoom]);
        octx.beginPath();
        if (p.cp1x !== undefined) {
          octx.moveTo(px, py);
          octx.lineTo(p.cp1x * layer.w, p.cp1y * layer.h);
        }
        if (p.cp2x !== undefined) {
          octx.moveTo(px, py);
          octx.lineTo(p.cp2x * layer.w, p.cp2y * layer.h);
        }
        octx.stroke();
        octx.setLineDash([]);

        for (const [cx, cy] of [
          [p.cp1x, p.cp1y],
          [p.cp2x, p.cp2y],
        ]) {
          if (cx === undefined) continue;
          octx.beginPath();
          octx.arc(cx * layer.w, cy * layer.h, 3 * invZoom, 0, Math.PI * 2);
          octx.fillStyle = '#9d5cf6';
          octx.fill();
        }
      }

      octx.beginPath();
      octx.arc(px, py, (i === 0 ? 6 : 4) * invZoom, 0, Math.PI * 2);
      octx.fillStyle = i === 0 ? '#9d5cf6' : '#ffffff';
      octx.strokeStyle = '#7c3aed';
      octx.lineWidth = 1.5 * invZoom;
      octx.fill();
      octx.stroke();
    }

    octx.restore();
  }

  #reset() {
    this.#points = [];
    this.#closed = false;
    this.#isDraggingHandle = false;
    this.#hoverPt = null;
  }
}
