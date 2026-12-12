import { cloneCrop, cloneMask } from '../Layer.js';

function clonePatch(patch) {
  const out = { ...patch };
  if ('crop' in out) out.crop = cloneCrop(out.crop);
  if ('mask' in out) out.mask = cloneMask(out.mask);
  return out;
}

/**
 * Undoable layer mutation command bound explicitly to `layerId` (never relies on active selection).
 */
export class UpdateLayerCommand {
  #store;
  #layerId;
  #before;
  #after;

  constructor(store, layerId, beforePatch, afterPatch, label = 'Update Layer') {
    this.#store = store;
    this.#layerId = layerId;
    this.#before = clonePatch(beforePatch);
    this.#after = clonePatch(afterPatch);
    this.label = label;
  }

  /**
   * Convenience factory that snapshots current values of `afterPatch` keys from the layer.
   */
  static fromLayer(store, layerId, afterPatch, label) {
    const layer = store.getLayerById(layerId);
    if (!layer) {
      throw new Error(`Cannot create UpdateLayerCommand: layer ${layerId} not found`);
    }
    const beforePatch = layer.snapshot(Object.keys(afterPatch));
    return new UpdateLayerCommand(store, layerId, beforePatch, afterPatch, label);
  }

  execute() {
    this.#store.updateLayer(this.#layerId, clonePatch(this.#after));
  }

  undo() {
    this.#store.updateLayer(this.#layerId, clonePatch(this.#before));
  }
}
