// ============================================================
//  EasyImg — app.js
//  Patterns: Command (undo/redo), Factory (layers), Observer (render)
// ============================================================

// ── TOAST ────────────────────────────────────────────────────
const toastEl = Object.assign(document.createElement('div'), { id: 'toast' });
document.body.appendChild(toastEl);
let _toastTimer = null;
function toast(msg, type = '') {
  toastEl.textContent = msg;
  toastEl.className = `show ${type}`;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => toastEl.className = '', 2000);
}

// ── CANVAS SETUP ─────────────────────────────────────────────
const mainCanvas   = document.getElementById('main-canvas');
const overlayCanvas = document.getElementById('overlay-canvas');
const ctx          = mainCanvas.getContext('2d');
const octx         = overlayCanvas.getContext('2d');
const wrapper      = document.getElementById('canvas-wrapper');

let canvasW = 800, canvasH = 600;
function setCanvasSize(w, h) {
  canvasW = w; canvasH = h;
  [mainCanvas, overlayCanvas].forEach(c => {
    c.width  = w; c.height = h;
    c.style.width  = w + 'px';
    c.style.height = h + 'px';
    c.style.position = 'absolute';
  });
  wrapper.style.width  = w + 'px';
  wrapper.style.height = h + 'px';
  render();
}

// ── ZOOM ─────────────────────────────────────────────────────
let zoom = 1;
function setZoom(z) {
  zoom = Math.max(0.05, Math.min(8, z));
  const w = document.getElementById('canvas-wrapper');
  w.style.transform = `scale(${zoom})`;
  w.style.transformOrigin = 'center center';
  document.getElementById('zoom-label').textContent = Math.round(zoom * 100) + '%';
}
function fitZoom() {
  const area  = document.getElementById('canvas-scroll-container');
  const ar    = area.clientWidth  - 48;
  const ah    = area.clientHeight - 48;
  const zw    = ar / canvasW;
  const zh    = ah / canvasH;
  setZoom(Math.min(zw, zh, 1));
}

// ── LAYER FACTORY ─────────────────────────────────────────────
let _layerId = 0;
const LayerFactory = {
  image(img, name) {
    const aspect = img.naturalWidth / img.naturalHeight;
    const maxW   = Math.min(canvasW * 0.8, img.naturalWidth);
    const maxH   = maxW / aspect;
    return {
      id:      ++_layerId,
      type:    'image',
      name:    name || `Image ${_layerId}`,
      visible: true,
      img,
      x:       (canvasW - maxW) / 2,
      y:       (canvasH - maxH) / 2,
      w:       maxW,
      h:       maxH,
      rotation: 0,
      opacity:  1,
      flipH:   false,
      flipV:   false,
      // crop (in image-space normalised 0-1)
      crop:    null, // { x, y, w, h } normalised
      // pen mask polygon in layer-local space (array of {x,y,cp1x?,cp1y?,cp2x?,cp2y?})
      mask:    null,
    };
  },
  text(str) {
    return {
      id:      ++_layerId,
      type:    'text',
      name:    `Text ${_layerId}`,
      visible: true,
      text:    str || 'Double-click to edit',
      x:       canvasW / 2,
      y:       canvasH / 2,
      fontSize: 48,
      fontFamily: 'Impact',
      color:   '#ffffff',
      stroke:  '#000000',
      strokeWidth: 3,
      rotation: 0,
      opacity:  1,
      align:   'center',
    };
  }
};

// ── STATE ─────────────────────────────────────────────────────
let layers        = [];
let selectedId    = null;
let activeTool    = 'select';
let isDragging    = false;
let dragStart     = null;
let dragLayerOrig = null;
let resizeHandle  = null;   // 'se','ne','nw','sw','n','e','s','w','rotate'
let penPoints     = [];     // [{x,y,cp1x?,cp1y?,cp2x?,cp2y?}]
let penClosed     = false;
let cropRect      = null;   // {x,y,w,h} on canvas in layer-local coords during crop
let cropDragStart = null;
let isDraggingCrop = false;

// ── COMMAND PATTERN ───────────────────────────────────────────
const history = { stack: [], ptr: -1 };

function execute(cmd) {
  // Discard redo branch
  history.stack.splice(history.ptr + 1);
  history.stack.push(cmd);
  history.ptr = history.stack.length - 1;
  cmd.execute();
  refreshUI();
}

function undo() {
  if (history.ptr < 0) return;
  history.stack[history.ptr].undo();
  history.ptr--;
  refreshUI();
}

function redo() {
  if (history.ptr >= history.stack.length - 1) return;
  history.ptr++;
  history.stack[history.ptr].execute();
  refreshUI();
}

// Command factories
const Cmd = {
  addLayer(layer) {
    return {
      execute() { layers.push(layer); selectedId = layer.id; },
      undo()    { layers = layers.filter(l => l.id !== layer.id); selectedId = null; }
    };
  },
  removeLayer(id) {
    let removed, idx;
    return {
      execute() {
        idx = layers.findIndex(l => l.id === id);
        removed = layers[idx];
        layers.splice(idx, 1);
        selectedId = null;
      },
      undo() { layers.splice(idx, 0, removed); selectedId = removed.id; }
    };
  },
  mutate(id, patches) {
    let before;
    return {
      execute() {
        const l = layers.find(l => l.id === id);
        if (!l) return;
        before = Object.fromEntries(Object.keys(patches).map(k => [k, l[k]]));
        Object.assign(l, patches);
      },
      undo() {
        const l = layers.find(l => l.id === id);
        if (l) Object.assign(l, before);
      }
    };
  },
  reorder(newOrder) {
    let prevOrder;
    return {
      execute() {
        prevOrder = layers.map(l => l.id);
        layers.sort((a, b) => newOrder.indexOf(a.id) - newOrder.indexOf(b.id));
      },
      undo() {
        layers.sort((a, b) => prevOrder.indexOf(a.id) - prevOrder.indexOf(b.id));
      }
    };
  }
};

// ── RENDER ─────────────────────────────────────────────────────
function render() {
  ctx.clearRect(0, 0, canvasW, canvasH);
  for (const layer of layers) {
    if (!layer.visible) continue;
    ctx.save();
    ctx.globalAlpha = layer.opacity;
    if (layer.type === 'image') renderImageLayer(layer);
    else if (layer.type === 'text') renderTextLayer(layer);
    ctx.restore();
  }
  renderOverlay();
}

function renderImageLayer(layer) {
  ctx.save();
  ctx.translate(layer.x + layer.w / 2, layer.y + layer.h / 2);
  ctx.rotate(layer.rotation);
  // Apply flip — scale around the local centre (already translated there)
  ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
  ctx.translate(-layer.w / 2, -layer.h / 2);

  // If mask exists, clip to it
  if (layer.mask && layer.mask.length >= 3) {
    ctx.save();
    ctx.beginPath();
    buildBezierPath(ctx, layer.mask, layer.w, layer.h);
    ctx.clip();
  }

  // Draw image with crop
  if (layer.crop) {
    const c = layer.crop;
    const iw = layer.img.naturalWidth, ih = layer.img.naturalHeight;
    ctx.drawImage(layer.img,
      c.x * iw, c.y * ih, c.w * iw, c.h * ih,
      0, 0, layer.w, layer.h
    );
  } else {
    ctx.drawImage(layer.img, 0, 0, layer.w, layer.h);
  }

  if (layer.mask && layer.mask.length >= 3) ctx.restore();
  ctx.restore();
}

function renderTextLayer(layer) {
  ctx.save();
  ctx.translate(layer.x, layer.y);
  ctx.rotate(layer.rotation);
  ctx.font = `${layer.fontSize}px "${layer.fontFamily}", Impact, sans-serif`;
  ctx.textAlign = layer.align;
  ctx.textBaseline = 'middle';

  // Stroke
  if (layer.strokeWidth > 0) {
    ctx.strokeStyle = layer.stroke;
    ctx.lineWidth   = layer.strokeWidth * 2;
    ctx.lineJoin    = 'round';
    ctx.strokeText(layer.text, 0, 0);
  }
  ctx.fillStyle = layer.color;
  ctx.fillText(layer.text, 0, 0);
  ctx.restore();
}

// Build bezier path from pen points (normalised to layer w/h)
function buildBezierPath(ctx, pts, w, h) {
  if (pts.length < 2) return;
  ctx.moveTo(pts[0].x * w, pts[0].y * h);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[i - 1];
    if (p.cp1x !== undefined) {
      ctx.bezierCurveTo(
        prev.cp2x !== undefined ? prev.cp2x * w : prev.x * w,
        prev.cp2y !== undefined ? prev.cp2y * h : prev.y * h,
        p.cp1x * w, p.cp1y * h,
        p.x * w, p.y * h
      );
    } else {
      ctx.lineTo(p.x * w, p.y * h);
    }
  }
  ctx.closePath();
}

// ── OVERLAY (selection, handles, pen, crop) ───────────────────
const HANDLE_SIZE = 7;

function renderOverlay() {
  octx.clearRect(0, 0, canvasW, canvasH);
  const layer = getSelected();
  if (!layer) return;

  if (activeTool === 'pen') {
    renderPenOverlay(layer);
    return;
  }
  if (activeTool === 'crop') {
    renderCropOverlay(layer);
    return;
  }

  // Selection box
  const b = layerBounds(layer);
  octx.save();
  octx.strokeStyle = '#7c3aed';
  octx.lineWidth   = 1.5;
  octx.setLineDash([5, 3]);
  octx.strokeRect(b.x, b.y, b.w, b.h);
  octx.setLineDash([]);

  // Handles
  const handles = getHandlePositions(b);
  for (const [, hx, hy] of handles) {
    octx.fillStyle   = '#fff';
    octx.strokeStyle = '#7c3aed';
    octx.lineWidth   = 1.5;
    octx.beginPath();
    octx.rect(hx - HANDLE_SIZE / 2, hy - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
    octx.fill(); octx.stroke();
  }
  // Rotation dot
  const cx = b.x + b.w / 2;
  octx.beginPath();
  octx.moveTo(cx, b.y);
  octx.lineTo(cx, b.y - 20);
  octx.strokeStyle = '#7c3aed'; octx.lineWidth = 1;
  octx.stroke();
  octx.beginPath();
  octx.arc(cx, b.y - 24, 5, 0, Math.PI * 2);
  octx.fillStyle = '#9d5cf6'; octx.fill();
  octx.restore();
}

function getHandlePositions(b) {
  return [
    ['nw', b.x,           b.y],
    ['n',  b.x + b.w / 2, b.y],
    ['ne', b.x + b.w,     b.y],
    ['e',  b.x + b.w,     b.y + b.h / 2],
    ['se', b.x + b.w,     b.y + b.h],
    ['s',  b.x + b.w / 2, b.y + b.h],
    ['sw', b.x,           b.y + b.h],
    ['w',  b.x,           b.y + b.h / 2],
  ];
}

function layerBounds(layer) {
  if (layer.type === 'text') {
    ctx.font = `${layer.fontSize}px "${layer.fontFamily}", Impact, sans-serif`;
    const m = ctx.measureText(layer.text);
    const tw = m.width;
    const th = layer.fontSize;
    return { x: layer.x - tw / 2, y: layer.y - th / 2, w: tw, h: th };
  }
  return { x: layer.x, y: layer.y, w: layer.w, h: layer.h };
}

function renderPenOverlay(layer) {
  if (penPoints.length === 0) return;
  const b = layerBounds(layer);
  octx.save();

  // Draw the current path
  octx.beginPath();
  octx.moveTo(penPoints[0].x * b.w + b.x, penPoints[0].y * b.h + b.y);
  for (let i = 1; i < penPoints.length; i++) {
    const p = penPoints[i];
    const prev = penPoints[i - 1];
    if (p.cp1x !== undefined) {
      octx.bezierCurveTo(
        prev.cp2x !== undefined ? prev.cp2x * b.w + b.x : prev.x * b.w + b.x,
        prev.cp2y !== undefined ? prev.cp2y * b.h + b.y : prev.y * b.h + b.y,
        p.cp1x * b.w + b.x, p.cp1y * b.h + b.y,
        p.x * b.w + b.x, p.y * b.h + b.y
      );
    } else {
      octx.lineTo(p.x * b.w + b.x, p.y * b.h + b.y);
    }
  }
  if (penClosed) { octx.closePath(); octx.fillStyle = 'rgba(124,58,237,0.15)'; octx.fill(); }
  octx.strokeStyle = '#7c3aed'; octx.lineWidth = 1.5; octx.setLineDash([4, 2]);
  octx.stroke(); octx.setLineDash([]);

  // Draw points
  for (let i = 0; i < penPoints.length; i++) {
    const p  = penPoints[i];
    const px = p.x * b.w + b.x;
    const py = p.y * b.h + b.y;
    octx.beginPath();
    octx.arc(px, py, i === 0 ? 6 : 4, 0, Math.PI * 2);
    octx.fillStyle   = i === 0 ? '#9d5cf6' : '#fff';
    octx.strokeStyle = '#7c3aed'; octx.lineWidth = 1.5;
    octx.fill(); octx.stroke();

    // control handles
    if (p.cp1x !== undefined) {
      const cx1 = p.cp1x * b.w + b.x, cy1 = p.cp1y * b.h + b.y;
      octx.strokeStyle = 'rgba(157,92,246,0.5)'; octx.lineWidth = 1; octx.setLineDash([2,2]);
      octx.beginPath(); octx.moveTo(px, py); octx.lineTo(cx1, cy1); octx.stroke();
      octx.setLineDash([]);
      octx.beginPath(); octx.arc(cx1, cy1, 3, 0, Math.PI * 2);
      octx.fillStyle = '#9d5cf6'; octx.fill();
    }
  }
  octx.restore();
}

function renderCropOverlay(layer) {
  if (!cropRect) return;
  const b = layerBounds(layer);
  const rx = b.x + cropRect.x * b.w;
  const ry = b.y + cropRect.y * b.h;
  const rw = cropRect.w * b.w;
  const rh = cropRect.h * b.h;

  octx.save();
  octx.fillStyle = 'rgba(0,0,0,0.5)';
  octx.fillRect(b.x, b.y, b.w, b.h);

  octx.clearRect(rx, ry, rw, rh);

  octx.strokeStyle = '#fff'; octx.lineWidth = 1.5;
  octx.strokeRect(rx, ry, rw, rh);
  // rule-of-thirds
  octx.strokeStyle = 'rgba(255,255,255,0.3)'; octx.lineWidth = 0.5;
  for (let i = 1; i < 3; i++) {
    octx.beginPath(); octx.moveTo(rx + rw * i / 3, ry); octx.lineTo(rx + rw * i / 3, ry + rh); octx.stroke();
    octx.beginPath(); octx.moveTo(rx, ry + rh * i / 3); octx.lineTo(rx + rw, ry + rh * i / 3); octx.stroke();
  }
  octx.restore();
}

// ── HIT TESTING ───────────────────────────────────────────────
// We derive canvas coords from the wrapper's bounding rect + current zoom,
// so it works even when the layer is larger than the visible viewport.
function canvasPoint(e) {
  const rect = wrapper.getBoundingClientRect();
  // rect is the SCALED wrapper, so divide by zoom to get canvas pixels
  return {
    x: (e.clientX - rect.left) / zoom,
    y: (e.clientY - rect.top)  / zoom
  };
}

function hitTestHandle(pt, layer) {
  const b = layerBounds(layer);
  const cx = b.x + b.w / 2;
  // rotation dot
  if (dist(pt, { x: cx, y: b.y - 24 }) < 8) return 'rotate';
  // corner & edge handles
  const handles = getHandlePositions(b);
  for (const [name, hx, hy] of handles) {
    if (dist(pt, { x: hx, y: hy }) < HANDLE_SIZE + 2) return name;
  }
  return null;
}

function hitTestLayer(pt, layer) {
  const b = layerBounds(layer);
  return pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// ── POINTER EVENTS ────────────────────────────────────────────
overlayCanvas.style.pointerEvents = 'auto';

overlayCanvas.addEventListener('mousedown', onMouseDown);
// Move + up on document so dragging outside the canvas doesn't drop the interaction
document.addEventListener('mousemove', onMouseMove);
document.addEventListener('mouseup',   onMouseUp);
overlayCanvas.addEventListener('dblclick',  onDblClick);
overlayCanvas.addEventListener('contextmenu', onRightClick);

function onMouseDown(e) {
  if (e.button === 2) return;
  const pt = canvasPoint(e);

  if (activeTool === 'select') handleSelectDown(pt, e);
  else if (activeTool === 'pen') handlePenDown(pt);
  else if (activeTool === 'crop') handleCropDown(pt);
}

function onMouseMove(e) {
  const pt = canvasPoint(e);
  if (activeTool === 'select') handleSelectMove(pt, e);
  else if (activeTool === 'crop') handleCropMove(pt);
  renderOverlay();
}

function onMouseUp(e) {
  const pt = canvasPoint(e);
  if (activeTool === 'select') handleSelectUp(pt);
  else if (activeTool === 'crop') handleCropUp();
}

function onDblClick(e) {
  const pt = canvasPoint(e);
  if (activeTool === 'select') {
    const layer = getSelected();
    if (layer && layer.type === 'text') startTextEdit(layer);
  }
  if (activeTool === 'crop') applyCrop();
}

function onRightClick(e) {
  e.preventDefault();
  if (activeTool === 'pen') {
    penPoints.pop();
    renderOverlay();
  }
}

// ── SELECT TOOL ───────────────────────────────────────────────
let _selectMutateSnapshot = null;

function handleSelectDown(pt, e) {
  const layer = getSelected();
  if (layer) {
    const h = hitTestHandle(pt, layer);
    if (h) {
      resizeHandle  = h;
      isDragging    = true;
      dragStart     = pt;
      dragLayerOrig = { ...layer };
      _selectMutateSnapshot = { ...layer };
      return;
    }
  }
  // try to pick a layer (top-most first)
  for (let i = layers.length - 1; i >= 0; i--) {
    if (layers[i].visible && hitTestLayer(pt, layers[i])) {
      selectedId    = layers[i].id;
      isDragging    = true;
      dragStart     = pt;
      dragLayerOrig = { ...layers[i] };
      _selectMutateSnapshot = { ...layers[i] };
      refreshUI();
      return;
    }
  }
  selectedId = null;
  refreshUI();
}

function handleSelectMove(pt, e) {
  if (!isDragging) {
    // Cursor hints
    const layer = getSelected();
    if (layer) {
      const h = hitTestHandle(pt, layer);
      overlayCanvas.style.cursor = h ? (h === 'rotate' ? 'crosshair' : h + '-resize') : (hitTestLayer(pt, layer) ? 'move' : 'default');
    }
    return;
  }
  const layer = layers.find(l => l.id === selectedId);
  if (!layer) return;
  const dx = pt.x - dragStart.x;
  const dy = pt.y - dragStart.y;

  if (!resizeHandle) {
    // Move
    layer.x = dragLayerOrig.x + dx;
    layer.y = dragLayerOrig.y + dy;
  } else if (resizeHandle === 'rotate') {
    const cx = dragLayerOrig.x + (dragLayerOrig.w  || 0) / 2;
    const cy = dragLayerOrig.y + (dragLayerOrig.h  || 0) / 2;
    layer.rotation = Math.atan2(pt.y - cy, pt.x - cx) + Math.PI / 2;
  } else {
    handleResize(layer, resizeHandle, dragLayerOrig, dx, dy);
  }
  render();
}

function handleSelectUp(pt) {
  let refreshNeeded = false;

  if (isDragging && _selectMutateSnapshot) {
    const layer = layers.find(l => l.id === selectedId);
    if (layer) {
      // Check if we actually moved or resized the layer
      const changed = ['x','y','w','h','rotation'].some(k => layer[k] !== _selectMutateSnapshot[k]);
      
      if (changed) {
        // Push silent command (already applied)
        const before = _selectMutateSnapshot;
        const after  = { x: layer.x, y: layer.y, w: layer.w, h: layer.h, rotation: layer.rotation };
        history.stack.splice(history.ptr + 1);
        history.stack.push({
          execute() { Object.assign(layers.find(l=>l.id===selectedId), after); refreshUI(); },
          undo()    { Object.assign(layers.find(l=>l.id===selectedId), before); refreshUI(); }
        });
        history.ptr = history.stack.length - 1;
        refreshNeeded = true;
      }
    }
  }
  
  // Reset states
  isDragging = false; 
  dragStart = null; 
  dragLayerOrig = null;
  resizeHandle = null; 
  _selectMutateSnapshot = null;
  
  // Only rebuild the UI if a canvas layer was actually transformed
  if (refreshNeeded) {
    refreshUI();
  }
}

function handleResize(layer, handle, orig, dx, dy) {
  if (layer.type === 'text') {
    layer.fontSize = Math.max(8, (orig.fontSize || 48) + dy * -0.5);
    return;
  }
  switch (handle) {
    case 'se': layer.w = Math.max(10, orig.w + dx); layer.h = Math.max(10, orig.h + dy); break;
    case 'sw': layer.x = orig.x + dx; layer.w = Math.max(10, orig.w - dx); layer.h = Math.max(10, orig.h + dy); break;
    case 'ne': layer.w = Math.max(10, orig.w + dx); layer.y = orig.y + dy; layer.h = Math.max(10, orig.h - dy); break;
    case 'nw': layer.x = orig.x + dx; layer.w = Math.max(10, orig.w - dx); layer.y = orig.y + dy; layer.h = Math.max(10, orig.h - dy); break;
    case 'e':  layer.w = Math.max(10, orig.w + dx); break;
    case 'w':  layer.x = orig.x + dx; layer.w = Math.max(10, orig.w - dx); break;
    case 's':  layer.h = Math.max(10, orig.h + dy); break;
    case 'n':  layer.y = orig.y + dy; layer.h = Math.max(10, orig.h - dy); break;
  }
}

// ── PEN TOOL ──────────────────────────────────────────────────
function handlePenDown(pt) {
  const layer = getSelected();
  if (!layer || layer.type !== 'image') { toast('Select an image layer first', 'error'); return; }
  const b = layerBounds(layer);

  // normalise to layer space
  const nx = (pt.x - b.x) / b.w;
  const ny = (pt.y - b.y) / b.h;

  // Close path if near first point
  if (penPoints.length >= 3) {
    const fp = penPoints[0];
    const fpx = fp.x * b.w + b.x;
    const fpy = fp.y * b.h + b.y;
    if (dist(pt, { x: fpx, y: fpy }) < 12) {
      penClosed = true;
      applyPenMask(layer);
      return;
    }
  }
  penPoints.push({ x: nx, y: ny });
}

function applyPenMask(layer) {
  if (penPoints.length < 3) return;
  execute(Cmd.mutate(layer.id, { mask: [...penPoints] }));
  penPoints = []; penClosed = false;
  setTool('select');
  toast('Mask applied ✓', 'success');
}

// ── CROP TOOL ─────────────────────────────────────────────────
function handleCropDown(pt) {
  const layer = getSelected();
  if (!layer || layer.type !== 'image') { toast('Select an image layer first', 'error'); return; }
  const b = layerBounds(layer);
  const nx = Math.max(0, Math.min(1, (pt.x - b.x) / b.w));
  const ny = Math.max(0, Math.min(1, (pt.y - b.y) / b.h));
  cropRect      = { x: nx, y: ny, w: 0, h: 0 };
  cropDragStart = { x: nx, y: ny };
  isDraggingCrop = true;
}

function handleCropMove(pt) {
  if (!isDraggingCrop || !cropDragStart) return;
  const layer = getSelected();
  if (!layer) return;
  const b = layerBounds(layer);
  const nx = Math.max(0, Math.min(1, (pt.x - b.x) / b.w));
  const ny = Math.max(0, Math.min(1, (pt.y - b.y) / b.h));
  cropRect = {
    x: Math.min(cropDragStart.x, nx),
    y: Math.min(cropDragStart.y, ny),
    w: Math.abs(nx - cropDragStart.x),
    h: Math.abs(ny - cropDragStart.y),
  };
}

function handleCropUp() {
  isDraggingCrop = false;
}

function applyCrop() {
  const layer = getSelected();
  if (!layer || !cropRect || cropRect.w < 0.01 || cropRect.h < 0.01) return;

  // Merge with existing crop
  const existing = layer.crop || { x: 0, y: 0, w: 1, h: 1 };
  const merged = {
    x: existing.x + cropRect.x * existing.w,
    y: existing.y + cropRect.y * existing.h,
    w: cropRect.w * existing.w,
    h: cropRect.h * existing.h,
  };
  execute(Cmd.mutate(layer.id, { crop: merged }));
  cropRect = null;
  setTool('select');
  toast('Crop applied ✓', 'success');
}

// ── TEXT EDITING ───────────────────────────────────────────────
function startTextEdit(layer) {
  const txt = prompt('Edit text:', layer.text);
  if (txt !== null) execute(Cmd.mutate(layer.id, { text: txt }));
}

// ── TOOL SWITCHING ─────────────────────────────────────────────
function setTool(tool) {
  activeTool = tool;
  penPoints  = []; penClosed = false;
  cropRect   = null; isDraggingCrop = false;
  document.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === tool));
  document.getElementById('pen-instructions').style.display  = tool === 'pen'  ? '' : 'none';
  document.getElementById('crop-instructions').style.display = tool === 'crop' ? '' : 'none';

  if (tool === 'text') {
    const layer = LayerFactory.text('Text');
    execute(Cmd.addLayer(layer));
    setTool('select');
  }
  renderOverlay();
}

// ── LAYER LIST UI ─────────────────────────────────────────────
function buildLayerList() {
  const ul = document.getElementById('layer-list');
  ul.innerHTML = '';
  for (let i = layers.length - 1; i >= 0; i--) {
    const l   = layers[i];
    const li  = document.createElement('li');
    li.className = 'layer-item' + (l.id === selectedId ? ' selected' : '');
    li.dataset.id = l.id;

    // thumbnail
    const td = document.createElement('div');
    td.className = 'layer-thumb';
    const tc = document.createElement('canvas');
    tc.width = 64; tc.height = 48;
    const tctx = tc.getContext('2d');
    if (l.type === 'image') {
      if (l.crop) {
        const c = l.crop, iw = l.img.naturalWidth, ih = l.img.naturalHeight;
        tctx.drawImage(l.img, c.x * iw, c.y * ih, c.w * iw, c.h * ih, 0, 0, 64, 48);
      } else {
        tctx.drawImage(l.img, 0, 0, 64, 48);
      }
    } else {
      tctx.fillStyle = '#000'; tctx.fillRect(0, 0, 64, 48);
      tctx.fillStyle = l.color; tctx.font = '14px Impact'; tctx.textAlign = 'center'; tctx.textBaseline = 'middle';
      tctx.fillText(l.text.substring(0, 6), 32, 24);
    }
    td.appendChild(tc); li.appendChild(td);

    // info
    const info = document.createElement('div');
    info.className = 'layer-info';
    info.innerHTML = `<div class="layer-name">${l.name}</div><div class="layer-type">${l.type}</div>`;
    li.appendChild(info);

    // visibility toggle
    const vis = document.createElement('button');
    vis.className = 'layer-vis' + (l.visible ? '' : ' hidden');
    vis.textContent = l.visible ? '👁' : '○';
    vis.addEventListener('click', e => {
      e.stopPropagation();
      execute(Cmd.mutate(l.id, { visible: !l.visible }));
    });
    li.appendChild(vis);

    li.addEventListener('click', () => { selectedId = l.id; refreshUI(); });
    ul.appendChild(li);
  }
  // Drag-to-reorder
  enableLayerDragReorder(ul);
}

let _dragLayerEl = null, _dragLayerSrcIdx = null;

function enableLayerDragReorder(ul) {
  ul.querySelectorAll('.layer-item').forEach(li => {
    li.setAttribute('draggable', true);
    li.addEventListener('dragstart', e => {
      _dragLayerEl = li;
      _dragLayerSrcIdx = [...ul.children].indexOf(li);
      li.style.opacity = '0.5';
    });
    li.addEventListener('dragend', () => { li.style.opacity = ''; _dragLayerEl = null; });
    li.addEventListener('dragover', e => { e.preventDefault(); });
    li.addEventListener('drop', e => {
      e.preventDefault();
      if (!_dragLayerEl || _dragLayerEl === li) return;
      const destIdx = [...ul.children].indexOf(li);
      // The list is reversed (top layer = first child), so reorder accordingly
      const reversed = [...layers].reverse();
      const [moved]  = reversed.splice(_dragLayerSrcIdx, 1);
      reversed.splice(destIdx, 0, moved);
      execute(Cmd.reorder(reversed.reverse().map(l => l.id)));
    });
  });
}

// ── PROPERTIES PANEL ─────────────────────────────────────────
function buildPropsPanel() {
  const el  = document.getElementById('props-content');
  const layer = getSelected();
  if (!layer) { el.innerHTML = '<div class="prop-hint">Select a layer to edit its properties.</div>'; return; }

  if (layer.type === 'image') buildImageProps(el, layer);
  else if (layer.type === 'text') buildTextProps(el, layer);
}

function prop(label, inputEl) {
  const row = document.createElement('div');
  row.className = 'prop-row';
  const lbl = document.createElement('span');
  lbl.className = 'prop-label'; lbl.textContent = label;
  row.appendChild(lbl); row.appendChild(inputEl);
  return row;
}

function numInput(value, min, max, step, onChange) {
  const inp = document.createElement('input');
  inp.type = 'number'; inp.className = 'prop-input prop-number';
  inp.value = Math.round(value * 100) / 100; inp.min = min; inp.max = max; inp.step = step;
  inp.addEventListener('change', () => onChange(parseFloat(inp.value)));
  return inp;
}

// Live number input — mutates directly for preview, pushes a single history entry on blur
function liveNumInput(getValue, min, max, step, onLive, onCommit) {
  const inp = document.createElement('input');
  inp.type = 'number'; inp.className = 'prop-input prop-number';
  inp.value = Math.round(getValue() * 100) / 100;
  inp.min = min; inp.max = max; inp.step = step;
  let _orig = null;
  inp.addEventListener('focus', () => { _orig = getValue(); });
  inp.addEventListener('input', () => {
    const v = parseFloat(inp.value);
    if (isFinite(v)) onLive(v);
  });
  inp.addEventListener('change', () => {
    const v = parseFloat(inp.value);
    if (isFinite(v) && _orig !== null) { onCommit(v, _orig); _orig = null; }
  });
  inp.addEventListener('blur', () => {
    const v = parseFloat(inp.value);
    if (isFinite(v) && _orig !== null && v !== _orig) { onCommit(v, _orig); _orig = null; }
  });
  return inp;
}

function buildImageProps(el, layer) {
  el.innerHTML = '';
  const title = document.createElement('div');
  title.className = 'prop-section-title'; title.textContent = 'Transform';
  el.appendChild(title);

  // For live inputs: directly mutate the live layer object for preview,
  // then push a proper undo-able command on commit. We look up the layer
  // from the live array so we never use a stale closure value.
  const live  = (patches) => { const l = layers.find(l => l.id === layer.id); if (l) Object.assign(l, patches); render(); };
  const commit = (patches, before) => {
    history.stack.splice(history.ptr + 1);
    history.stack.push({
      execute() { const l = layers.find(l=>l.id===layer.id); if(l) Object.assign(l, patches); refreshUI(); },
      undo()    { const l = layers.find(l=>l.id===layer.id); if(l) Object.assign(l, before);  refreshUI(); }
    });
    history.ptr = history.stack.length - 1;
    refreshUI();
  };

  el.appendChild(prop('X', liveNumInput(() => layers.find(l=>l.id===layer.id)?.x ?? layer.x, -9999, 9999, 1,
    v => live({x:v}), (v,o) => commit({x:v},{x:o}))));
  el.appendChild(prop('Y', liveNumInput(() => layers.find(l=>l.id===layer.id)?.y ?? layer.y, -9999, 9999, 1,
    v => live({y:v}), (v,o) => commit({y:v},{y:o}))));
  el.appendChild(prop('W', liveNumInput(() => layers.find(l=>l.id===layer.id)?.w ?? layer.w, 1, 9999, 1,
    v => live({w:v}), (v,o) => commit({w:v},{w:o}))));
  el.appendChild(prop('H', liveNumInput(() => layers.find(l=>l.id===layer.id)?.h ?? layer.h, 1, 9999, 1,
    v => live({h:v}), (v,o) => commit({h:v},{h:o}))));
  el.appendChild(prop('Rot°', liveNumInput(
    () => Math.round((layers.find(l=>l.id===layer.id)?.rotation ?? layer.rotation) * 180 / Math.PI),
    -360, 360, 1,
    v => live({ rotation: v * Math.PI / 180 }),
    (v, o) => commit({ rotation: v * Math.PI / 180 }, { rotation: o * Math.PI / 180 })
  )));
  el.appendChild(prop('Opacity', liveNumInput(
    () => Math.round((layers.find(l=>l.id===layer.id)?.opacity ?? layer.opacity) * 100),
    0, 100, 1,
    v => live({ opacity: v / 100 }),
    (v, o) => commit({ opacity: v / 100 }, { opacity: o / 100 })
  )));

  const actTitle = document.createElement('div');
  actTitle.className = 'prop-section-title'; actTitle.textContent = 'Actions';
  el.appendChild(actTitle);

  // Flip — read the LIVE layer from the array so the toggle always sees the current value
  const flipRow = document.createElement('div');
  flipRow.style.cssText = 'display:flex;gap:6px;';
  const btnFlipH = document.createElement('button');
  btnFlipH.className = 'btn-full'; btnFlipH.textContent = '↔ Flip H';
  btnFlipH.style.flex = '1';
  btnFlipH.addEventListener('click', () => {
    const l = layers.find(l => l.id === layer.id);
    if (l) execute(Cmd.mutate(l.id, { flipH: !l.flipH }));
  });
  const btnFlipV = document.createElement('button');
  btnFlipV.className = 'btn-full'; btnFlipV.textContent = '↕ Flip V';
  btnFlipV.style.flex = '1';
  btnFlipV.addEventListener('click', () => {
    const l = layers.find(l => l.id === layer.id);
    if (l) execute(Cmd.mutate(l.id, { flipV: !l.flipV }));
  });
  flipRow.appendChild(btnFlipH); flipRow.appendChild(btnFlipV);
  el.appendChild(flipRow);

  const btnCrop = document.createElement('button');
  btnCrop.className = 'btn-full'; btnCrop.textContent = '✂ Crop Image';
  btnCrop.addEventListener('click', () => setTool('crop'));
  el.appendChild(btnCrop);

  const btnPen = document.createElement('button');
  btnPen.className = 'btn-full'; btnPen.textContent = '⬡ Draw Mask';
  btnPen.addEventListener('click', () => setTool('pen'));
  el.appendChild(btnPen);

  const btnDuplicate = document.createElement('button');
  btnDuplicate.className = 'btn-full'; btnDuplicate.textContent = '⧉ Duplicate Layer';
  btnDuplicate.addEventListener('click', duplicateSelectedLayer);
  el.appendChild(btnDuplicate);

  if (layer.mask) {
    const btnClearMask = document.createElement('button');
    btnClearMask.className = 'btn-full danger'; btnClearMask.textContent = '✕ Clear Mask';
    btnClearMask.addEventListener('click', () => execute(Cmd.mutate(layer.id, { mask: null })));
    el.appendChild(btnClearMask);
  }
  if (layer.crop) {
    const btnClearCrop = document.createElement('button');
    btnClearCrop.className = 'btn-full danger'; btnClearCrop.textContent = '✕ Reset Crop';
    btnClearCrop.addEventListener('click', () => execute(Cmd.mutate(layer.id, { crop: null })));
    el.appendChild(btnClearCrop);
  }
}

function buildTextProps(el, layer) {
  el.innerHTML = '';

  const live  = (patches) => { const l = layers.find(l => l.id === layer.id); if (l) Object.assign(l, patches); render(); };
  const commit = (patches, before) => {
    history.stack.splice(history.ptr + 1);
    history.stack.push({
      execute() { const l = layers.find(l=>l.id===layer.id); if(l) Object.assign(l, patches); refreshUI(); },
      undo()    { const l = layers.find(l=>l.id===layer.id); if(l) Object.assign(l, before);  refreshUI(); }
    });
    history.ptr = history.stack.length - 1;
    refreshUI();
  };
  // Simple one-shot mutate (for things where live preview isn't needed)
  const mutate = patches => execute(Cmd.mutate(layer.id, patches));

  const tTitle = document.createElement('div'); tTitle.className = 'prop-section-title'; tTitle.textContent = 'Text';
  el.appendChild(tTitle);

  const txtInput = document.createElement('input');
  txtInput.type = 'text'; txtInput.className = 'prop-input'; txtInput.value = layer.text;
  txtInput.style.width = '100%';
  txtInput.addEventListener('input', () => live({ text: txtInput.value }));
  txtInput.addEventListener('change', () => mutate({ text: txtInput.value }));
  el.appendChild(txtInput);

  const fontRow = document.createElement('div'); fontRow.className = 'prop-row';
  const fontLbl = document.createElement('span'); fontLbl.className = 'prop-label'; fontLbl.textContent = 'Font';
  const fontSel = document.createElement('select'); fontSel.className = 'prop-select';
  ['Impact','Arial','Arial Black','Georgia','Times New Roman','Courier New','Comic Sans MS','Verdana','Trebuchet MS','Tahoma'].forEach(f => {
    const o = document.createElement('option'); o.value = f; o.textContent = f;
    if (f === layer.fontFamily) o.selected = true;
    fontSel.appendChild(o);
  });
  fontSel.addEventListener('change', () => mutate({ fontFamily: fontSel.value }));
  fontRow.appendChild(fontLbl); fontRow.appendChild(fontSel);
  el.appendChild(fontRow);

  el.appendChild(prop('Size', liveNumInput(
    () => layers.find(l=>l.id===layer.id)?.fontSize ?? layer.fontSize, 8, 999, 1,
    v => live({ fontSize: v }),
    (v, o) => commit({ fontSize: v }, { fontSize: o })
  )));

  // Color row
  const colorRow = document.createElement('div'); colorRow.className = 'prop-row';
  const colorLbl = document.createElement('span'); colorLbl.className = 'prop-label'; colorLbl.textContent = 'Fill / Stroke';
  const colorPair = document.createElement('div'); colorPair.style.cssText = 'display:flex;gap:6px;align-items:center;';
  const fillPick = document.createElement('input'); fillPick.type = 'color'; fillPick.value = layer.color;
  fillPick.addEventListener('input', () => live({ color: fillPick.value }));
  fillPick.addEventListener('change', () => mutate({ color: fillPick.value }));
  const strokePick = document.createElement('input'); strokePick.type = 'color'; strokePick.value = layer.stroke;
  strokePick.addEventListener('input', () => live({ stroke: strokePick.value }));
  strokePick.addEventListener('change', () => mutate({ stroke: strokePick.value }));
  colorPair.appendChild(fillPick);
  const sep = document.createElement('span'); sep.textContent = '/'; sep.style.color = 'var(--text-muted)';
  colorPair.appendChild(sep); colorPair.appendChild(strokePick);
  colorRow.appendChild(colorLbl); colorRow.appendChild(colorPair);
  el.appendChild(colorRow);

  el.appendChild(prop('Stroke W', liveNumInput(
    () => layers.find(l=>l.id===layer.id)?.strokeWidth ?? layer.strokeWidth, 0, 30, 0.5,
    v => live({ strokeWidth: v }),
    (v, o) => commit({ strokeWidth: v }, { strokeWidth: o })
  )));

  el.appendChild(prop('Opacity', liveNumInput(
    () => Math.round((layers.find(l=>l.id===layer.id)?.opacity ?? layer.opacity) * 100),
    0, 100, 1,
    v => live({ opacity: v / 100 }),
    (v, o) => commit({ opacity: v / 100 }, { opacity: o / 100 })
  )));

  const xForm = document.createElement('div'); xForm.className = 'prop-section-title'; xForm.textContent = 'Transform';
  el.appendChild(xForm);
  el.appendChild(prop('X', liveNumInput(() => layers.find(l=>l.id===layer.id)?.x ?? layer.x, -9999, 9999, 1,
    v => live({x:v}), (v,o) => commit({x:v},{x:o}))));
  el.appendChild(prop('Y', liveNumInput(() => layers.find(l=>l.id===layer.id)?.y ?? layer.y, -9999, 9999, 1,
    v => live({y:v}), (v,o) => commit({y:v},{y:o}))));
  el.appendChild(prop('Rot°', liveNumInput(
    () => Math.round((layers.find(l=>l.id===layer.id)?.rotation ?? layer.rotation) * 180 / Math.PI),
    -360, 360, 1,
    v => live({ rotation: v * Math.PI / 180 }),
    (v, o) => commit({ rotation: v * Math.PI / 180 }, { rotation: o * Math.PI / 180 })
  )));

  const actTitle = document.createElement('div'); 
  actTitle.className = 'prop-section-title'; actTitle.textContent = 'Actions';
  el.appendChild(actTitle);

  const btnDuplicate = document.createElement('button');
  btnDuplicate.className = 'btn-full'; btnDuplicate.textContent = '⧉ Duplicate Layer';
  btnDuplicate.addEventListener('click', duplicateSelectedLayer);
  el.appendChild(btnDuplicate);
}

// ── REFRESH ───────────────────────────────────────────────────
function getSelected() { return layers.find(l => l.id === selectedId) || null; }

function refreshUI() {
  render();
  buildLayerList();
  buildPropsPanel();
}

// ── IMAGE LOADING ─────────────────────────────────────────────
function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) { reject(new Error('Not an image')); return; }
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => resolve({ img, name: file.name });
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function addImageFile(file) {
  try {
    const { img, name } = await loadImageFromFile(file);
    const layer = LayerFactory.image(img, name.replace(/\.[^.]+$/, ''));
    execute(Cmd.addLayer(layer));
  } catch (e) { toast('Could not load image', 'error'); }
}

// ── CLIPBOARD PASTE ───────────────────────────────────────────
async function pasteFromClipboard() {
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      for (const type of item.types) {
        if (type.startsWith('image/')) {
          const blob = await item.getType(type);
          const img  = new Image();
          img.onload = () => {
            const layer = LayerFactory.image(img, 'Pasted');
            execute(Cmd.addLayer(layer));
          };
          img.src = URL.createObjectURL(blob);
          return;
        }
      }
    }
    toast('No image in clipboard', 'error');
  } catch {
    toast('Clipboard read failed — use Ctrl+V on canvas', 'error');
  }
}

// ── EXPORT ────────────────────────────────────────────────────
function compositeToBlob(cb) {
  // Render to an offscreen canvas at full size
  const off = document.createElement('canvas');
  off.width  = canvasW; off.height = canvasH;
  const offCtx = off.getContext('2d');
  for (const layer of layers) {
    if (!layer.visible) continue;
    offCtx.save(); offCtx.globalAlpha = layer.opacity;
    if (layer.type === 'image') {
      offCtx.save();
      offCtx.translate(layer.x + layer.w / 2, layer.y + layer.h / 2);
      offCtx.rotate(layer.rotation);
      offCtx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
      offCtx.translate(-layer.w / 2, -layer.h / 2);
      if (layer.mask && layer.mask.length >= 3) {
        offCtx.save(); offCtx.beginPath();
        buildBezierPath(offCtx, layer.mask, layer.w, layer.h);
        offCtx.clip();
      }
      if (layer.crop) {
        const c = layer.crop, iw = layer.img.naturalWidth, ih = layer.img.naturalHeight;
        offCtx.drawImage(layer.img, c.x*iw, c.y*ih, c.w*iw, c.h*ih, 0, 0, layer.w, layer.h);
      } else {
        offCtx.drawImage(layer.img, 0, 0, layer.w, layer.h);
      }
      if (layer.mask && layer.mask.length >= 3) offCtx.restore();
      offCtx.restore();
    } else if (layer.type === 'text') {
      offCtx.save();
      offCtx.translate(layer.x, layer.y); offCtx.rotate(layer.rotation);
      offCtx.font = `${layer.fontSize}px "${layer.fontFamily}", Impact, sans-serif`;
      offCtx.textAlign = layer.align; offCtx.textBaseline = 'middle';
      if (layer.strokeWidth > 0) {
        offCtx.strokeStyle = layer.stroke; offCtx.lineWidth = layer.strokeWidth * 2;
        offCtx.lineJoin = 'round'; offCtx.strokeText(layer.text, 0, 0);
      }
      offCtx.fillStyle = layer.color; offCtx.fillText(layer.text, 0, 0);
      offCtx.restore();
    }
    offCtx.restore();
  }
  off.toBlob(cb, 'image/png');
}

// ── DUPLICATE LAYER ───────────────────────────────────────────
function duplicateSelectedLayer() {
  const layer = getSelected();
  if (!layer) return;

  const duplicate = { ...layer };
  duplicate.id = ++_layerId;
  duplicate.name = `${layer.name} Copy`;
  
  // Offset slightly so it doesn't perfectly hide the original
  duplicate.x += 20;
  duplicate.y += 20;

  // Deep clone objects/arrays to prevent reference-sharing bugs
  if (duplicate.mask) {
    duplicate.mask = duplicate.mask.map(pt => ({ ...pt }));
  }
  if (duplicate.crop) {
    duplicate.crop = { ...duplicate.crop };
  }

  // Push the new layer via the command system
  execute(Cmd.addLayer(duplicate));
  toast('Layer duplicated ✓', 'success');
}

function downloadExport() {
  compositeToBlob(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'meme.png';
    a.click();
    toast('Downloaded!', 'success');
  });
}

async function copyExport() {
  try {
    compositeToBlob(async blob => {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast('Copied to clipboard ✓', 'success');
      } catch { toast('Copy failed — check permissions', 'error'); }
    });
  } catch { toast('Export failed', 'error'); }
}

// ── KEYBOARD ──────────────────────────────────────────────────
document.addEventListener('keydown', e => {
  const tag = document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  if (e.ctrlKey || e.metaKey) {
    if (e.key === 'z') { e.preventDefault(); undo(); }
    if (e.key === 'y') { e.preventDefault(); redo(); }
    if (e.key === 'v') { e.preventDefault(); pasteFromClipboard(); }
    if (e.key === 'd' || e.key === 'D') { e.preventDefault(); duplicateSelectedLayer(); }
  }
  if (e.key === 'v' && !e.ctrlKey && !e.metaKey) setTool('select');
  if (e.key === 'c' && !e.ctrlKey && !e.metaKey) setTool('crop');
  if (e.key === 'p') setTool('pen');
  if (e.key === 't') setTool('text');
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (selectedId) execute(Cmd.removeLayer(selectedId));
  }
  if (e.key === 'Enter') {
    if (activeTool === 'pen') { const l = getSelected(); if (l) applyPenMask(l); }
    if (activeTool === 'crop') applyCrop();
  }
  if (e.key === 'Escape') {
    penPoints = []; cropRect = null; setTool('select');
  }
  // Nudge
  if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) {
    const l = getSelected(); if (!l) return;
    const d = e.shiftKey ? 10 : 1;
    const dx = e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0;
    const dy = e.key === 'ArrowUp'   ? -d : e.key === 'ArrowDown'  ? d : 0;
    execute(Cmd.mutate(l.id, { x: l.x + dx, y: l.y + dy }));
  }
});

// Global paste (Ctrl+V with canvas focused)
document.addEventListener('paste', async e => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) { await addImageFile(file); return; }
    }
  }
});

// ── WIRE UP BUTTONS ───────────────────────────────────────────
document.getElementById('btn-undo').addEventListener('click', undo);
document.getElementById('btn-redo').addEventListener('click', redo);
document.getElementById('btn-export-copy').addEventListener('click', copyExport);
document.getElementById('btn-export-download').addEventListener('click', downloadExport);
document.getElementById('btn-delete-layer').addEventListener('click', () => {
  if (selectedId) execute(Cmd.removeLayer(selectedId));
});
document.getElementById('btn-zoom-in').addEventListener('click', () => setZoom(zoom * 1.25));
document.getElementById('btn-zoom-out').addEventListener('click', () => setZoom(zoom / 1.25));
document.getElementById('btn-zoom-fit').addEventListener('click', fitZoom);

// ── CANVAS SIZE SLIDERS ───────────────────────────────────────
(function () {
  const wSlider = document.getElementById('canvas-w-slider');
  const hSlider = document.getElementById('canvas-h-slider');
  const wNum    = document.getElementById('canvas-w');
  const hNum    = document.getElementById('canvas-h');

  function applySize() {
    const w = parseInt(wNum.value, 10);
    const h = parseInt(hNum.value, 10);
    if (w >= 100 && h >= 100) setCanvasSize(w, h);
  }

  wSlider.addEventListener('input', () => { wNum.value = wSlider.value; applySize(); });
  hSlider.addEventListener('input', () => { hNum.value = hSlider.value; applySize(); });
  wNum.addEventListener('change', () => { wSlider.value = wNum.value; applySize(); });
  hNum.addEventListener('change', () => { hSlider.value = hNum.value; applySize(); });
})();

document.getElementById('btn-add-image').addEventListener('click', () => {
  document.getElementById('file-input').click();
});
document.getElementById('btn-paste-image').addEventListener('click', pasteFromClipboard);
document.getElementById('file-input').addEventListener('change', async e => {
  for (const file of e.target.files) await addImageFile(file);
  e.target.value = '';
});

// Tool buttons
document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
  btn.addEventListener('click', () => setTool(btn.dataset.tool));
});

// Drag-and-drop onto canvas area
const canvasArea = document.getElementById('canvas-area');
canvasArea.addEventListener('dragover', e => { e.preventDefault(); canvasArea.classList.add('dragover'); });
canvasArea.addEventListener('dragleave', () => canvasArea.classList.remove('dragover'));
canvasArea.addEventListener('drop', async e => {
  e.preventDefault(); canvasArea.classList.remove('dragover');
  for (const file of e.dataTransfer.files) await addImageFile(file);
  for (const item of e.dataTransfer.items) {
    if (item.kind === 'string' && item.type === 'text/uri-list') {
      item.getAsString(async url => {
        try {
          const img = new Image(); img.crossOrigin = 'anonymous';
          img.onload = () => { execute(Cmd.addLayer(LayerFactory.image(img, 'Dropped'))); };
          img.src = url;
        } catch {}
      });
    }
  }
});

// Scroll-to-zoom in canvas area
document.getElementById('canvas-scroll-container').addEventListener('wheel', e => {
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    setZoom(zoom * (e.deltaY < 0 ? 1.1 : 0.9));
  }
}, { passive: false });

// ── INIT ──────────────────────────────────────────────────────
setCanvasSize(800, 600);
setZoom(1);
setTimeout(fitZoom, 100);
refreshUI();