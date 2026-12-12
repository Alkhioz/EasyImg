import { EVENTS } from '../config/constants.js';
import { clamp, worldToLayerNormalized } from '../domain/Geometry.js';
import { UpdateLayerCommand } from '../domain/commands/index.js';
import { BaseTool } from './BaseTool.js';

export class CropTool extends BaseTool {
  #store;
  #commandManager;
  #eventBus;
  #switchTool;

  #cropRect = null;
  #dragStart = null;
  #isDragging = false;

  constructor({ store, commandManager, eventBus, switchTool }) {
    super('crop', 'Crop');
    this.#store = store;
    this.#commandManager = commandManager;
    this.#eventBus = eventBus;
    this.#switchTool = switchTool;
  }

  onDeactivate() {
    this.#reset();
  }

  onPointerDown(pt) {
    const layer = this.#store.getSelectedLayer();
    if (!layer || layer.type !== 'image') {
      this.#eventBus.emit(EVENTS.TOAST, { message: 'Select an image layer first', type: 'error' });
      return;
    }
    const npt = worldToLayerNormalized(pt, layer, { accountForFlip: true });
    const nx = clamp(npt.x, 0, 1);
    const ny = clamp(npt.y, 0, 1);

    this.#dragStart = { x: nx, y: ny };
    this.#cropRect = { x: nx, y: ny, w: 0, h: 0 };
    this.#isDragging = true;
  }

  onPointerMove(pt) {
    if (!this.#isDragging || !this.#dragStart) return;
    const layer = this.#store.getSelectedLayer();
    if (!layer || layer.type !== 'image') return;

    const npt = worldToLayerNormalized(pt, layer, { accountForFlip: true });
    const nx = clamp(npt.x, 0, 1);
    const ny = clamp(npt.y, 0, 1);

    this.#cropRect = {
      x: Math.min(this.#dragStart.x, nx),
      y: Math.min(this.#dragStart.y, ny),
      w: Math.abs(nx - this.#dragStart.x),
      h: Math.abs(ny - this.#dragStart.y),
    };
  }

  onPointerUp() {
    this.#isDragging = false;
  }

  onDoubleClick() {
    this.applyCrop();
  }

  onKeyDown(event) {
    if (event.key === 'Enter') {
      this.applyCrop();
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

  applyCrop() {
    const layer = this.#store.getSelectedLayer();
    if (!layer || layer.type !== 'image' || !this.#cropRect) return false;
    if (this.#cropRect.w < 0.01 || this.#cropRect.h < 0.01) return false;

    const existing = layer.crop || { x: 0, y: 0, w: 1, h: 1 };
    const merged = {
      x: existing.x + this.#cropRect.x * existing.w,
      y: existing.y + this.#cropRect.y * existing.h,
      w: this.#cropRect.w * existing.w,
      h: this.#cropRect.h * existing.h,
    };

    const cmd = UpdateLayerCommand.fromLayer(this.#store, layer.id, { crop: merged }, 'Crop Image');
    this.#commandManager.execute(cmd);
    this.#reset();
    this.#switchTool('select');
    this.#eventBus.emit(EVENTS.TOAST, { message: 'Crop applied ✓', type: 'success' });
    return true;
  }

  renderOverlay(octx, { store }) {
    const layer = store.getSelectedLayer();
    if (!layer || layer.type !== 'image' || !this.#cropRect) return;

    const rx = this.#cropRect.x * layer.w;
    const ry = this.#cropRect.y * layer.h;
    const rw = this.#cropRect.w * layer.w;
    const rh = this.#cropRect.h * layer.h;
    const invZoom = 1 / Math.max(0.25, store.getZoom());

    octx.save();
    octx.translate(layer.x + layer.w / 2, layer.y + layer.h / 2);
    octx.rotate(layer.rotation || 0);
    octx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
    octx.translate(-layer.w / 2, -layer.h / 2);

    // Dim everything outside the crop rectangle using even-odd fill rule
    octx.beginPath();
    octx.rect(0, 0, layer.w, layer.h);
    octx.rect(rx, ry, rw, rh);
    octx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    octx.fill('evenodd');

    octx.strokeStyle = '#ffffff';
    octx.lineWidth = 1.5 * invZoom;
    octx.strokeRect(rx, ry, rw, rh);

    // Rule of thirds
    octx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    octx.lineWidth = 0.75 * invZoom;
    for (let i = 1; i < 3; i++) {
      octx.beginPath();
      octx.moveTo(rx + (rw * i) / 3, ry);
      octx.lineTo(rx + (rw * i) / 3, ry + rh);
      octx.stroke();

      octx.beginPath();
      octx.moveTo(rx, ry + (rh * i) / 3);
      octx.lineTo(rx + rw, ry + (rh * i) / 3);
      octx.stroke();
    }

    octx.restore();
  }

  #reset() {
    this.#cropRect = null;
    this.#dragStart = null;
    this.#isDragging = false;
  }
}
