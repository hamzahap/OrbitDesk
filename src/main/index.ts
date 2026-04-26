import { app, BrowserWindow } from 'electron';
import { join } from 'node:path';
import { DefaultProviderRegistry } from './providers/registry';
import { ensureDemoData } from './services/demoData';
import { OrchestratorService } from './services/orchestrator';
import { PersistenceService } from './services/persistence';
import { registerIpcHandlers } from './ipc';
import { ProviderHealthService } from './services/providerHealth';

let mainWindow: BrowserWindow | undefined;

async function createWindow(): Promise<void> {
  const persistence = new PersistenceService(app.getPath('userData'));
  await persistence.init();
  const demoWorkspacePath = await ensureDemoData(persistence);
  const health = new ProviderHealthService();
  const registry = new DefaultProviderRegistry(health);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 680,
    title: 'Orbit Desk',
    backgroundColor: '#0e1117',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  const orchestrator = new OrchestratorService(persistence, registry, (event) => {
    mainWindow?.webContents.send('runs:event', event);
  });

  registerIpcHandlers(mainWindow, {
    persistence,
    orchestrator,
    registry,
    health,
    demoWorkspacePath
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    await mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    await mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = undefined;
  });
}

void app.whenReady().then(() => {
  app.setAppUserModelId('Orbit Desk');
  void createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
