/**
 * Abstract base class for interactive canvas tools (State / Strategy pattern).
 */
export class BaseTool {
  constructor(id, label) {
    this.id = id;
    this.label = label;
  }

  onActivate() {}
  onDeactivate() {}
  onPointerDown(_pt, _event, _ctx) {}
  onPointerMove(_pt, _event, _ctx) {}
  onPointerUp(_pt, _event, _ctx) {}
  onDoubleClick(_pt, _event, _ctx) {}
  onContextMenu(_pt, _event, _ctx) {}
  onKeyDown(_event) {
    return false;
  }
  getCursor(_pt, _ctx) {
    return 'default';
  }
  renderOverlay(_octx, _helpers) {}
}
