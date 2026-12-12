import { Container } from './core/Container.js';
import { ErrorBoundary } from './core/ErrorBoundary.js';
import { EventBus } from './core/EventBus.js';
import { Logger } from './core/Logger.js';
import { Store } from './core/Store.js';
import { CommandManager } from './core/CommandManager.js';

import { LayerFactory } from './domain/LayerFactory.js';

import { LayerRendererRegistry } from './rendering/LayerRenderers.js';
import { CanvasRenderer } from './rendering/CanvasRenderer.js';
import { OverlayRenderer } from './rendering/OverlayRenderer.js';
import { RenderScheduler } from './rendering/RenderScheduler.js';

import { ToolManager } from './tools/ToolManager.js';
import { SelectTool } from './tools/SelectTool.js';
import { CropTool } from './tools/CropTool.js';
import { PenTool } from './tools/PenTool.js';
import { TextTool } from './tools/TextTool.js';

import { ImageLoaderService } from './services/ImageLoaderService.js';
import { ExportService } from './services/ExportService.js';
import { ProjectService } from './services/ProjectService.js';
import { ShortcutService } from './services/ShortcutService.js';

import { ToastService } from './ui/ToastService.js';
import { ModalService } from './ui/ModalService.js';
import { TopBar } from './ui/TopBar.js';
import { Toolbar } from './ui/Toolbar.js';
import { CanvasViewport } from './ui/CanvasViewport.js';
import { LayerPanel } from './ui/LayerPanel.js';
import { PropertiesPanel } from './ui/PropertiesPanel.js';

/**
 * Composition Root — builds and wires the entire EasyImg application via DI Container.
 */
export function createApplication() {
  const container = new Container();

  container.registerSingleton('logger', () => new Logger({ level: 'info' }));
  container.registerSingleton('eventBus', () => new EventBus());
  container.registerSingleton(
    'errorBoundary',
    (c) => new ErrorBoundary({ logger: c.resolve('logger'), eventBus: c.resolve('eventBus') })
  );
  container.registerSingleton('store', () => new Store());
  container.registerSingleton(
    'commandManager',
    (c) => new CommandManager({ eventBus: c.resolve('eventBus') })
  );
  container.registerSingleton('layerFactory', () => new LayerFactory());

  container.registerSingleton('layerRenderers', () => new LayerRendererRegistry());
  container.registerSingleton(
    'canvasRenderer',
    (c) => new CanvasRenderer({ layerRenderers: c.resolve('layerRenderers') })
  );

  container.registerSingleton('toolManager', (c) => {
    const store = c.resolve('store');
    const commandManager = c.resolve('commandManager');
    const eventBus = c.resolve('eventBus');
    const layerFactory = c.resolve('layerFactory');
    const manager = new ToolManager({ store, eventBus });
    const switchTool = (id) => manager.setTool(id);

    manager
      .register(new SelectTool({ store, commandManager, eventBus }))
      .register(new CropTool({ store, commandManager, eventBus, switchTool }))
      .register(new PenTool({ store, commandManager, eventBus, switchTool }))
      .register(new TextTool({ store, layerFactory, commandManager, switchTool }));

    return manager;
  });

  container.registerSingleton(
    'overlayRenderer',
    (c) => new OverlayRenderer({ toolManager: c.resolve('toolManager'), store: c.resolve('store') })
  );

  container.registerSingleton('renderScheduler', (c) => {
    return new RenderScheduler({
      onRenderMain: () => c.resolve('canvasViewport').renderMainNow(),
      onRenderOverlay: () => c.resolve('canvasViewport').renderOverlayNow(),
    });
  });

  container.registerSingleton(
    'imageLoader',
    (c) => new ImageLoaderService({ eventBus: c.resolve('eventBus') })
  );
  container.registerSingleton(
    'exportService',
    (c) =>
      new ExportService({
        store: c.resolve('store'),
        canvasRenderer: c.resolve('canvasRenderer'),
        eventBus: c.resolve('eventBus'),
      })
  );
  container.registerSingleton(
    'projectService',
    (c) =>
      new ProjectService({
        store: c.resolve('store'),
        layerFactory: c.resolve('layerFactory'),
        commandManager: c.resolve('commandManager'),
        imageLoader: c.resolve('imageLoader'),
        eventBus: c.resolve('eventBus'),
        logger: c.resolve('logger'),
      })
  );

  container.registerSingleton('modalService', () => new ModalService());
  container.registerSingleton(
    'toastService',
    (c) => new ToastService({ eventBus: c.resolve('eventBus') })
  );

  container.registerSingleton(
    'shortcutService',
    (c) =>
      new ShortcutService({
        store: c.resolve('store'),
        commandManager: c.resolve('commandManager'),
        toolManager: c.resolve('toolManager'),
        layerFactory: c.resolve('layerFactory'),
        projectService: c.resolve('projectService'),
        eventBus: c.resolve('eventBus'),
        modalService: c.resolve('modalService'),
      })
  );

  container.registerSingleton(
    'topBar',
    (c) =>
      new TopBar({
        store: c.resolve('store'),
        commandManager: c.resolve('commandManager'),
        exportService: c.resolve('exportService'),
        projectService: c.resolve('projectService'),
        eventBus: c.resolve('eventBus'),
      })
  );

  container.registerSingleton(
    'toolbar',
    (c) =>
      new Toolbar({
        store: c.resolve('store'),
        toolManager: c.resolve('toolManager'),
        commandManager: c.resolve('commandManager'),
        layerFactory: c.resolve('layerFactory'),
        imageLoader: c.resolve('imageLoader'),
        eventBus: c.resolve('eventBus'),
      })
  );

  container.registerSingleton(
    'canvasViewport',
    (c) =>
      new CanvasViewport({
        store: c.resolve('store'),
        toolManager: c.resolve('toolManager'),
        commandManager: c.resolve('commandManager'),
        layerFactory: c.resolve('layerFactory'),
        imageLoader: c.resolve('imageLoader'),
        canvasRenderer: c.resolve('canvasRenderer'),
        overlayRenderer: c.resolve('overlayRenderer'),
        renderScheduler: c.resolve('renderScheduler'),
        eventBus: c.resolve('eventBus'),
      })
  );

  container.registerSingleton(
    'layerPanel',
    (c) =>
      new LayerPanel({
        store: c.resolve('store'),
        commandManager: c.resolve('commandManager'),
      })
  );

  container.registerSingleton(
    'propertiesPanel',
    (c) =>
      new PropertiesPanel({
        store: c.resolve('store'),
        commandManager: c.resolve('commandManager'),
        toolManager: c.resolve('toolManager'),
        layerFactory: c.resolve('layerFactory'),
        modalService: c.resolve('modalService'),
        eventBus: c.resolve('eventBus'),
      })
  );

  return container;
}

async function bootstrap() {
  const container = createApplication();
  const errorBoundary = container.resolve('errorBoundary');
  errorBoundary.install();

  const toastService = container.resolve('toastService');
  const topBar = container.resolve('topBar');
  const toolbar = container.resolve('toolbar');
  const canvasViewport = container.resolve('canvasViewport');
  const layerPanel = container.resolve('layerPanel');
  const propertiesPanel = container.resolve('propertiesPanel');
  const shortcutService = container.resolve('shortcutService');
  const projectService = container.resolve('projectService');
  const store = container.resolve('store');

  toastService.mount();
  topBar.mount();
  toolbar.mount();
  canvasViewport.mount();
  layerPanel.mount();
  propertiesPanel.mount();
  shortcutService.bind();

  // Restore last autosaved project if available
  await projectService.restoreAutosave();

  // Schedule debounced autosave whenever document state changes
  const unsubLayers = store.subscribe('layers', () => projectService.scheduleAutosave());
  const unsubCanvas = store.subscribe('canvas', () => projectService.scheduleAutosave());

  // Fit viewport after layout settles
  setTimeout(() => canvasViewport.fitZoom(), 80);

  return {
    container,
    destroy() {
      unsubLayers();
      unsubCanvas();
      shortcutService.destroy();
      projectService.destroy();
      topBar.destroy();
      toolbar.destroy();
      canvasViewport.destroy();
      layerPanel.destroy();
      propertiesPanel.destroy();
      toastService.destroy();
      container.resolve('renderScheduler').destroy();
      errorBoundary.destroy();
    },
  };
}

if (typeof document !== 'undefined') {
  bootstrap();
}
