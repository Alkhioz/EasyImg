export const CANVAS_LIMITS = Object.freeze({
  minWidth: 100,
  maxWidth: 3840,
  minHeight: 100,
  maxHeight: 2160,
  defaultWidth: 800,
  defaultHeight: 600,
});

export const ZOOM_LIMITS = Object.freeze({
  min: 0.05,
  max: 8,
  stepFactor: 1.25,
  wheelFactor: 1.1,
  fitPadding: 48,
});

export const LAYER_LIMITS = Object.freeze({
  minSize: 10,
  minTextSize: 8,
  maxTextSize: 999,
  duplicateOffset: 20,
  handleSize: 7,
  rotateHandleOffset: 24,
  penCloseThreshold: 12,
});

export const HISTORY_LIMITS = Object.freeze({
  maxDepth: 100,
});

export const AVAILABLE_FONTS = Object.freeze([
  'Impact',
  'Arial',
  'Arial Black',
  'Georgia',
  'Times New Roman',
  'Courier New',
  'Comic Sans MS',
  'Verdana',
  'Trebuchet MS',
  'Tahoma',
]);

export const STORAGE_KEYS = Object.freeze({
  autosave: 'easyimg:autosave:v1',
});

export const EVENTS = Object.freeze({
  TOAST: 'ui:toast',
  TOOL_CHANGED: 'tool:changed',
  CANVAS_FIT: 'viewport:fit',
  TEXT_EDIT_REQUESTED: 'layer:text-edit-requested',
  HISTORY_CHANGED: 'history:changed',
  ERROR_CAPTURED: 'system:error-captured',
  PROJECT_LOADED: 'project:loaded',
});
