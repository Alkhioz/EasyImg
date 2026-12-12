# EasyImg — Modern Vanilla JS Image & Meme Studio

Zero-dependency, modular Vanilla JS (ES2022+ native ES Modules) canvas editor featuring layered state management, undo/redo history, rotation-aware geometry, non-destructive cropping and Bézier masking, JSON project persistence, and automated unit tests.

## Architecture & Design Patterns

```text
src/
├── config/constants.js        # Frozen application bounds, fonts, storage keys, event names
├── core/
│   ├── Container.js           # IoC / Dependency Injection Container (singleton, factory, value)
│   ├── EventBus.js            # Pub/Sub Mediator with disposable subscriptions
│   ├── Store.js               # Observable state store with granular subscription channels
│   ├── CommandManager.js      # Bounded Command / Memento undo-redo stack
│   ├── Logger.js              # Leveled structured logger
│   └── ErrorBoundary.js       # Global runtime error / unhandledrejection capture
├── domain/
│   ├── Layer.js               # BaseLayer, ImageLayer, TextLayer models & snapshots
│   ├── LayerFactory.js        # Factory Method + Prototype cloning + JSON rehydration
│   ├── Geometry.js            # Pure 2D math (world/local transforms, rotated OBB hit-testing, anchor-pinned resize)
│   └── commands/              # Add, Remove, Update, Reorder, ResizeCanvas, Batch (Composite)
├── rendering/
│   ├── LayerRenderers.js      # Strategy Registry for layer types
│   ├── CanvasRenderer.js      # Unified compositor shared by live viewport & ExportService
│   ├── OverlayRenderer.js     # Tool-delegated selection boxes, handles, crop & pen overlays
│   └── RenderScheduler.js     # rAF dirty-flag batching (main vs overlay)
├── tools/                     # State / Strategy pattern tools + ToolManager state machine
├── services/                  # ImageLoader, Export (Facade), Project (JSON + autosave), Shortcuts
└── ui/                        # XSS-safe DOM builders (dom.js), Base Component, TopBar, Toolbar, Viewport, LayerPanel, PropertiesPanel, Modal, Toast
```

## Getting Started

Run the zero-dependency static dev server:

```bash
npm start
```

Then open `http://127.0.0.1:3000` in your browser.

Run the automated test suite (`node:test`):

```bash
npm test
```

## Deployment (Vercel)

This project is configured for zero-build static deployment on Vercel via `vercel.json` and `.vercelignore` (which excludes `tests/`, `scripts/`, and project metadata from public static output and applies security headers).

```bash
vercel deploy
```

## Keyboard Shortcuts

- `V` / `C` / `P` / `T`: Switch to Select / Crop / Pen Mask / Text tool
- `Ctrl/Cmd + Z`: Undo
- `Ctrl/Cmd + Y` or `Ctrl/Cmd + Shift + Z`: Redo
- `Ctrl/Cmd + D`: Duplicate selected layer
- `Ctrl/Cmd + S`: Save project as `.easyimg.json`
- `Ctrl/Cmd + V`: Paste image from clipboard
- `Delete` / `Backspace`: Delete selected layer
- `Arrow Keys` (`+ Shift` for 10px): Nudge selected layer
- `Shift` while resizing/rotating: Lock aspect ratio / snap rotation to 15° increments
- `Enter` / `Escape`: Apply or cancel Crop / Pen Mask
