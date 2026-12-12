export function cloneCrop(crop) {
  return crop ? { x: crop.x, y: crop.y, w: crop.w, h: crop.h } : null;
}

export function cloneMask(mask) {
  return Array.isArray(mask) ? mask.map((pt) => ({ ...pt })) : null;
}

/**
 * Base layer model with patch application and snapshot serialization.
 */
export class BaseLayer {
  constructor({ id, type, name, visible = true, x = 0, y = 0, rotation = 0, opacity = 1 }) {
    this.id = id;
    this.type = type;
    this.name = String(name || `Layer ${id}`);
    this.visible = Boolean(visible);
    this.x = Number.isFinite(x) ? x : 0;
    this.y = Number.isFinite(y) ? y : 0;
    this.rotation = Number.isFinite(rotation) ? rotation : 0;
    this.opacity = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
  }

  applyPatch(patch) {
    for (const [key, value] of Object.entries(patch)) {
      if (key === 'id' || key === 'type') continue;
      if (key === 'crop') {
        this.crop = cloneCrop(value);
      } else if (key === 'mask') {
        this.mask = cloneMask(value);
      } else if (key === 'opacity' && Number.isFinite(value)) {
        this.opacity = Math.max(0, Math.min(1, value));
      } else {
        this[key] = value;
      }
    }
  }

  snapshot(keys) {
    const out = {};
    for (const k of keys) {
      if (k === 'crop') out.crop = cloneCrop(this.crop);
      else if (k === 'mask') out.mask = cloneMask(this.mask);
      else out[k] = this[k];
    }
    return out;
  }
}

/**
 * Raster image layer with non-destructive crop and Bezier mask.
 */
export class ImageLayer extends BaseLayer {
  constructor(props) {
    super({ ...props, type: 'image' });
    this.img = props.img;
    this.src = props.src || props.img?.src || '';
    this.w = Math.max(1, Number(props.w) || 100);
    this.h = Math.max(1, Number(props.h) || 100);
    this.flipH = Boolean(props.flipH);
    this.flipV = Boolean(props.flipV);
    this.crop = cloneCrop(props.crop);
    this.mask = cloneMask(props.mask);
  }

  clone(newId, { offset = 20 } = {}) {
    return new ImageLayer({
      id: newId,
      name: `${this.name} Copy`,
      visible: this.visible,
      img: this.img,
      src: this.src,
      x: this.x + offset,
      y: this.y + offset,
      w: this.w,
      h: this.h,
      rotation: this.rotation,
      opacity: this.opacity,
      flipH: this.flipH,
      flipV: this.flipV,
      crop: cloneCrop(this.crop),
      mask: cloneMask(this.mask),
    });
  }

  toJSON() {
    return {
      id: this.id,
      type: 'image',
      name: this.name,
      visible: this.visible,
      src: this.src,
      x: this.x,
      y: this.y,
      w: this.w,
      h: this.h,
      rotation: this.rotation,
      opacity: this.opacity,
      flipH: this.flipH,
      flipV: this.flipV,
      crop: cloneCrop(this.crop),
      mask: cloneMask(this.mask),
    };
  }
}

/**
 * Vector text layer with stroke, alignment, and font styling.
 */
export class TextLayer extends BaseLayer {
  constructor(props) {
    super({ ...props, type: 'text' });
    this.text = props.text ?? 'Double-click to edit';
    this.fontSize = Math.max(8, Number(props.fontSize) || 48);
    this.fontFamily = props.fontFamily || 'Impact';
    this.color = props.color || '#ffffff';
    this.stroke = props.stroke || '#000000';
    this.strokeWidth = Math.max(0, Number(props.strokeWidth ?? 3));
    this.align = props.align || 'center';
  }

  clone(newId, { offset = 20 } = {}) {
    return new TextLayer({
      id: newId,
      name: `${this.name} Copy`,
      visible: this.visible,
      text: this.text,
      x: this.x + offset,
      y: this.y + offset,
      fontSize: this.fontSize,
      fontFamily: this.fontFamily,
      color: this.color,
      stroke: this.stroke,
      strokeWidth: this.strokeWidth,
      rotation: this.rotation,
      opacity: this.opacity,
      align: this.align,
    });
  }

  toJSON() {
    return {
      id: this.id,
      type: 'text',
      name: this.name,
      visible: this.visible,
      text: this.text,
      x: this.x,
      y: this.y,
      fontSize: this.fontSize,
      fontFamily: this.fontFamily,
      color: this.color,
      stroke: this.stroke,
      strokeWidth: this.strokeWidth,
      rotation: this.rotation,
      opacity: this.opacity,
      align: this.align,
    };
  }
}
