import { buildBezierPath } from '../domain/Geometry.js';

export const ImageLayerRenderer = {
  render(ctx, layer) {
    if (!layer.img) return;
    ctx.save();
    ctx.translate(layer.x + layer.w / 2, layer.y + layer.h / 2);
    ctx.rotate(layer.rotation || 0);
    ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
    ctx.translate(-layer.w / 2, -layer.h / 2);

    const hasMask = Array.isArray(layer.mask) && layer.mask.length >= 3;
    if (hasMask) {
      ctx.save();
      ctx.beginPath();
      buildBezierPath(ctx, layer.mask, layer.w, layer.h, { close: true });
      ctx.clip();
    }

    if (layer.crop) {
      const c = layer.crop;
      const iw = layer.img.naturalWidth || layer.img.width;
      const ih = layer.img.naturalHeight || layer.img.height;
      ctx.drawImage(
        layer.img,
        c.x * iw,
        c.y * ih,
        c.w * iw,
        c.h * ih,
        0,
        0,
        layer.w,
        layer.h
      );
    } else {
      ctx.drawImage(layer.img, 0, 0, layer.w, layer.h);
    }

    if (hasMask) {
      ctx.restore();
    }
    ctx.restore();
  },
};

export const TextLayerRenderer = {
  render(ctx, layer) {
    ctx.save();
    ctx.translate(layer.x, layer.y);
    ctx.rotate(layer.rotation || 0);
    ctx.font = `${layer.fontSize}px "${layer.fontFamily}", Impact, sans-serif`;
    ctx.textAlign = layer.align || 'center';
    ctx.textBaseline = 'middle';

    if (layer.strokeWidth > 0) {
      ctx.strokeStyle = layer.stroke;
      ctx.lineWidth = layer.strokeWidth * 2;
      ctx.lineJoin = 'round';
      ctx.strokeText(layer.text, 0, 0);
    }
    ctx.fillStyle = layer.color;
    ctx.fillText(layer.text, 0, 0);
    ctx.restore();
  },
};

/**
 * Strategy Registry mapping layer types to rendering strategies.
 */
export class LayerRendererRegistry {
  #renderers = new Map();

  constructor() {
    this.register('image', ImageLayerRenderer);
    this.register('text', TextLayerRenderer);
  }

  register(type, renderer) {
    if (!renderer || typeof renderer.render !== 'function') {
      throw new TypeError(`Renderer for "${type}" must expose render(ctx, layer)`);
    }
    this.#renderers.set(type, renderer);
    return this;
  }

  render(ctx, layer) {
    const renderer = this.#renderers.get(layer.type);
    if (!renderer) return;
    renderer.render(ctx, layer);
  }
}
