import { clipboard, dialog, ipcMain, shell, type BrowserWindow } from 'electron';
import { z } from 'zod';
import { settingsSchema, startRunInputSchema } from '../shared/schemas';
import type { AppSettings } from '../shared/schemas';
import type { PersistenceService } from './services/persistence';
import type { OrchestratorService } from './services/orchestrator';
import type { DefaultProviderRegistry } from './providers/registry';
import { getGitInfo } from './services/git';
import type { ProviderHealthService } from './services/providerHealth';

export interface IpcServices {
  persistence: PersistenceService;
  orchestrator: OrchestratorService;
  registry: DefaultProviderRegistry;
  health: ProviderHealthService;
  demoWorkspacePath: string;
}

export function registerIpcHandlers(window: BrowserWindow, services: IpcServices): void {
  ipcMain.handle('app:getInitialState', async () => {
    const settings = await services.persistence.getSettings();
    const [runs, providerStatuses] = await Promise.all([
      services.persistence.listRuns(),
      services.registry.checkAll(settings)
    ]);
    await services.persistence.saveProviderCheckLog(providerStatuses);
    return {
      settings: publicSettings(settings),
      runs,
      providerStatuses,
      demoWorkspacePath: services.demoWorkspacePath
    };
  });

  ipcMain.handle('settings:save', async (_event, raw) => {
    const incoming = settingsSchema.parse(raw);
    const existing = await services.persistence.getSettings();
    const saved = await services.persistence.saveSettings({
      ...incoming,
      geminiApiKey: incoming.geminiApiKey || existing.geminiApiKey
    });
    return publicSettings(saved);
  });

  ipcMain.handle('providers:check', async () => {
    const settings = await services.persistence.getSettings();
    const statuses = await services.registry.checkAll(settings);
    await services.persistence.saveProviderCheckLog(statuses);
    return statuses;
  });

  ipcMain.handle('providers:claudeDoctor', async () => {
    const settings = await services.persistence.getSettings();
    const result = await services.health.runClaudeDoctor(settings);
    await services.persistence.saveProviderDoctorLog(result);
    return result;
  });

  ipcMain.handle('dialog:pickWorkspace', async () => {
    const result = await dialog.showOpenDialog(window, {
      title: 'Choose workspace folder',
      properties: ['openDirectory', 'createDirectory']
    });
    return result.canceled ? undefined : result.filePaths[0];
  });

  ipcMain.handle('dialog:pickImages', async () => {
    const result = await dialog.showOpenDialog(window, {
      title: 'Attach reference images',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Images',
          extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']
        }
      ]
    });
    return result.canceled ? [] : result.filePaths;
  });

  ipcMain.handle('runs:start', async (_event, raw) => {
    return services.orchestrator.startRun(startRunInputSchema.parse(raw));
  });

  ipcMain.handle('runs:rerun', async (_event, raw) => {
    const id = z.string().parse(raw);
    return services.orchestrator.rerun(id);
  });

  ipcMain.handle('runs:list', async () => services.persistence.listRuns());

  ipcMain.handle('runs:get', async (_event, raw) => {
    const id = z.string().parse(raw);
    return services.persistence.getRun(id);
  });

  ipcMain.handle('workspace:gitInfo', async (_event, raw) => {
    const workspacePath = z.string().min(1).parse(raw);
    return getGitInfo(workspacePath);
  });

  ipcMain.handle('shell:openPath', async (_event, raw) => {
    const path = z.string().min(1).parse(raw);
    return shell.openPath(path);
  });

  ipcMain.handle('shell:showItemInFolder', (_event, raw) => {
    const path = z.string().min(1).parse(raw);
    shell.showItemInFolder(path);
  });

  ipcMain.handle('clipboard:writeText', (_event, raw) => {
    clipboard.writeText(z.string().parse(raw));
  });
}

function publicSettings(settings: AppSettings): AppSettings {
  return settingsSchema.parse({
    ...settings,
    geminiApiKey: undefined
  });
}
