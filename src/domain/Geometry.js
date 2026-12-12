import { LAYER_LIMITS } from '../config/constants.js';

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Rotates a world point into local coordinates centered around `center` by `-rotation`.
 * @param {{ x: number, y: number }} pt
 * @param {{ x: number, y: number }} center
 * @param {number} rotation
 * @returns {{ x: number, y: number }}
 */
export function worldToLocal(pt, center, rotation = 0) {
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  if (!rotation) return { x: dx, y: dy };
  const cos = Math.cos(-rotation);
  const sin = Math.sin(-rotation);
  return {
    x: dx * cos - dy * sin,
    y: dx * sin + dy * cos,
  };
}

/**
 * Rotates a local offset around `center` by `+rotation` back to world space.
 * @param {{ x: number, y: number }} localPt
 * @param {{ x: number, y: number }} center
 * @param {number} rotation
 * @returns {{ x: number, y: number }}
 */
export function localToWorld(localPt, center, rotation = 0) {
  if (!rotation) {
    return { x: center.x + localPt.x, y: center.y + localPt.y };
  }
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return {
    x: center.x + localPt.x * cos - localPt.y * sin,
    y: center.y + localPt.x * sin + localPt.y * cos,
  };
}

/**
 * Computes unrotated axis-aligned bounds + rotation pivot for a layer.
 * @param {object} layer
 * @param {CanvasRenderingContext2D | null} [measureCtx]
 * @returns {{ x: number, y: number, w: number, h: number, cx: number, cy: number, pivotX: number, pivotY: number }}
 */
export function getLayerBounds(layer, measureCtx = null) {
  if (layer.type === 'text') {
    let tw;
    if (measureCtx) {
      measureCtx.save();
      measureCtx.font = `${layer.fontSize}px "${layer.fontFamily}", Impact, sans-serif`;
      tw = Math.max(12, measureCtx.measureText(layer.text || '').width);
      measureCtx.restore();
    } else {
      tw = Math.max(20, (layer.text?.length || 1) * layer.fontSize * 0.6);
    }
    const th = layer.fontSize * 1.15;
    let x = layer.x - tw / 2;
    if (layer.align === 'left') x = layer.x;
    else if (layer.align === 'right') x = layer.x - tw;
    const y = layer.y - th / 2;
    return {
      x,
      y,
      w: tw,
      h: th,
      cx: x + tw / 2,
      cy: y + th / 2,
      pivotX: layer.x,
      pivotY: layer.y,
    };
  }

  return {
    x: layer.x,
    y: layer.y,
    w: layer.w,
    h: layer.h,
    cx: layer.x + layer.w / 2,
    cy: layer.y + layer.h / 2,
    pivotX: layer.x + layer.w / 2,
    pivotY: layer.y + layer.h / 2,
  };
}

/**
 * Converts a world point into [0..1] normalized coordinates of an image layer,
 * accounting for rotation and optional horizontal/vertical flip.
 * @param {{ x: number, y: number }} pt
 * @param {object} layer
 * @param {{ accountForFlip?: boolean }} [options]
 * @returns {{ x: number, y: number }}
 */
export function worldToLayerNormalized(pt, layer, { accountForFlip = false } = {}) {
  const center = { x: layer.x + layer.w / 2, y: layer.y + layer.h / 2 };
  const local = worldToLocal(pt, center, layer.rotation || 0);
  const lx = accountForFlip && layer.flipH ? -local.x : local.x;
  const ly = accountForFlip && layer.flipV ? -local.y : local.y;
  return {
    x: (lx + layer.w / 2) / layer.w,
    y: (ly + layer.h / 2) / layer.h,
  };
}

/**
 * Converts a [0..1] normalized point inside an image layer back to world coordinates.
 * @param {{ x: number, y: number }} npt
 * @param {object} layer
 * @param {{ accountForFlip?: boolean }} [options]
 * @returns {{ x: number, y: number }}
 */
export function layerNormalizedToWorld(npt, layer, { accountForFlip = false } = {}) {
  const center = { x: layer.x + layer.w / 2, y: layer.y + layer.h / 2 };
  let lx = npt.x * layer.w - layer.w / 2;
  let ly = npt.y * layer.h - layer.h / 2;
  if (accountForFlip && layer.flipH) lx = -lx;
  if (accountForFlip && layer.flipV) ly = -ly;
  return localToWorld({ x: lx, y: ly }, center, layer.rotation || 0);
}

/**
 * Returns local handle coordinates relative to the layer's rotation pivot.
 * @param {ReturnType<typeof getLayerBounds>} bounds
 * @returns {{ box: { x: number, y: number, w: number, h: number }, handles: Array<[string, number, number]>, rotate: { x: number, y: number, stemY: number } }}
 */
export function getLocalOverlayGeometry(bounds) {
  const ox = bounds.x - bounds.pivotX;
  const oy = bounds.y - bounds.pivotY;
  const w = bounds.w;
  const h = bounds.h;
  const midX = ox + w / 2;
  const midY = oy + h / 2;

  return {
    box: { x: ox, y: oy, w, h },
    handles: [
      ['nw', ox, oy],
      ['n', midX, oy],
      ['ne', ox + w, oy],
      ['e', ox + w, midY],
      ['se', ox + w, oy + h],
      ['s', midX, oy + h],
      ['sw', ox, oy + h],
      ['w', ox, midY],
    ],
    rotate: {
      x: midX,
      stemY: oy,
      y: oy - LAYER_LIMITS.rotateHandleOffset,
    },
  };
}

/**
 * Hit-tests selection handles (including rotation handle) in rotated local layer space.
 * @param {{ x: number, y: number }} worldPt
 * @param {object} layer
 * @param {number} [zoom]
 * @param {CanvasRenderingContext2D | null} [measureCtx]
 * @returns {string | null}
 */
export function hitTestHandle(worldPt, layer, zoom = 1, measureCtx = null) {
  const bounds = getLayerBounds(layer, measureCtx);
  const localPt = worldToLocal(worldPt, { x: bounds.pivotX, y: bounds.pivotY }, layer.rotation || 0);
  const geom = getLocalOverlayGeometry(bounds);
  const scaleTol = 1 / Math.max(0.25, zoom);

  if (distance(localPt, geom.rotate) < 8 * scaleTol) {
    return 'rotate';
  }

  const threshold = (LAYER_LIMITS.handleSize + 2) * scaleTol;
  for (const [name, hx, hy] of geom.handles) {
    if (distance(localPt, { x: hx, y: hy }) < threshold) {
      return name;
    }
  }
  return null;
}

/**
 * Hit-tests whether a world point lies inside the rotated layer bounding box.
 * @param {{ x: number, y: number }} worldPt
 * @param {object} layer
 * @param {CanvasRenderingContext2D | null} [measureCtx]
 * @returns {boolean}
 */
export function hitTestLayer(worldPt, layer, measureCtx = null) {
  const bounds = getLayerBounds(layer, measureCtx);
  const localPt = worldToLocal(worldPt, { x: bounds.pivotX, y: bounds.pivotY }, layer.rotation || 0);
  const ox = bounds.x - bounds.pivotX;
  const oy = bounds.y - bounds.pivotY;
  return (
    localPt.x >= ox &&
    localPt.x <= ox + bounds.w &&
    localPt.y >= oy &&
    localPt.y <= oy + bounds.h
  );
}

/**
 * Computes resized image rect in world space while pinning the opposite anchor edge/corner,
 * supporting rotated layers and optional aspect ratio lock.
 * @param {{ x: number, y: number, w: number, h: number, rotation?: number }} orig
 * @param {string} handle
 * @param {number} worldDx
 * @param {number} worldDy
 * @param {{ preserveAspect?: boolean, minSize?: number }} [options]
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
export function computeResizedImageRect(
  orig,
  handle,
  worldDx,
  worldDy,
  { preserveAspect = false, minSize = LAYER_LIMITS.minSize } = {}
) {
  const rotation = orig.rotation || 0;
  const cos = Math.cos(-rotation);
  const sin = Math.sin(-rotation);
  const ldx = worldDx * cos - worldDy * sin;
  const ldy = worldDx * sin + worldDy * cos;

  let sx = 0;
  let sy = 0;
  let dw = 0;
  let dh = 0;

  switch (handle) {
    case 'e': sx = 1; dw = ldx; break;
    case 'w': sx = -1; dw = -ldx; break;
    case 's': sy = 1; dh = ldy; break;
    case 'n': sy = -1; dh = -ldy; break;
    case 'se': sx = 1; sy = 1; dw = ldx; dh = ldy; break;
    case 'sw': sx = -1; sy = 1; dw = -ldx; dh = ldy; break;
    case 'ne': sx = 1; sy = -1; dw = ldx; dh = -ldy; break;
    case 'nw': sx = -1; sy = -1; dw = -ldx; dh = -ldy; break;
    default:
      return { x: orig.x, y: orig.y, w: orig.w, h: orig.h };
  }

  let newW = Math.max(minSize, orig.w + dw);
  let newH = Math.max(minSize, orig.h + dh);

  if (preserveAspect && sx !== 0 && sy !== 0 && orig.h > 0 && orig.w > 0) {
    const aspect = orig.w / orig.h;
    const relW = Math.abs(newW - orig.w) / orig.w;
    const relH = Math.abs(newH - orig.h) / orig.h;
    if (relW >= relH) {
      newH = Math.max(minSize, newW / aspect);
      newW = newH * aspect;
      if (newW < minSize) {
        newW = minSize;
        newH = newW / aspect;
      }
    } else {
      newW = Math.max(minSize, newH * aspect);
      newH = newW / aspect;
      if (newH < minSize) {
        newH = minSize;
        newW = newH * aspect;
      }
    }
  }

  const actualDw = newW - orig.w;
  const actualDh = newH - orig.h;
  const localShiftX = (sx * actualDw) / 2;
  const localShiftY = (sy * actualDh) / 2;

  const rCos = Math.cos(rotation);
  const rSin = Math.sin(rotation);
  const worldShiftX = localShiftX * rCos - localShiftY * rSin;
  const worldShiftY = localShiftX * rSin + localShiftY * rCos;

  const newCx = orig.x + orig.w / 2 + worldShiftX;
  const newCy = orig.y + orig.h / 2 + worldShiftY;

  return {
    x: newCx - newW / 2,
    y: newCy - newH / 2,
    w: newW,
    h: newH,
  };
}

/**
 * Draws a Bezier path onto a Canvas 2D context from normalized points.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array<{ x: number, y: number, cp1x?: number, cp1y?: number, cp2x?: number, cp2y?: number }>} pts
 * @param {number} w
 * @param {number} h
 * @param {{ offsetX?: number, offsetY?: number, close?: boolean }} [options]
 */
export function buildBezierPath(ctx, pts, w, h, { offsetX = 0, offsetY = 0, close = true } = {}) {
  if (!pts || pts.length < 2) return;
  ctx.moveTo(offsetX + pts[0].x * w, offsetY + pts[0].y * h);

  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[i - 1];
    if (p.cp1x !== undefined || prev.cp2x !== undefined) {
      ctx.bezierCurveTo(
        offsetX + (prev.cp2x !== undefined ? prev.cp2x : prev.x) * w,
        offsetY + (prev.cp2y !== undefined ? prev.cp2y : prev.y) * h,
        offsetX + (p.cp1x !== undefined ? p.cp1x : p.x) * w,
        offsetY + (p.cp1y !== undefined ? p.cp1y : p.y) * h,
        offsetX + p.x * w,
        offsetY + p.y * h
      );
    } else {
      ctx.lineTo(offsetX + p.x * w, offsetY + p.y * h);
    }
  }

  if (close) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (first.cp1x !== undefined || last.cp2x !== undefined) {
      ctx.bezierCurveTo(
        offsetX + (last.cp2x !== undefined ? last.cp2x : last.x) * w,
        offsetY + (last.cp2y !== undefined ? last.cp2y : last.y) * h,
        offsetX + (first.cp1x !== undefined ? first.cp1x : first.x) * w,
        offsetY + (first.cp1y !== undefined ? first.cp1y : first.y) * h,
        offsetX + first.x * w,
        offsetY + first.y * h
      );
    }
    ctx.closePath();
  }
}
