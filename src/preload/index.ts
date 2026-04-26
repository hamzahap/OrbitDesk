import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  GitInfo,
  ProviderCommandDiagnostic,
  ProviderStatus,
  RunEvent,
  RunRecord,
  StartRunInput
} from '../shared/schemas';

export interface InitialState {
  settings: AppSettings;
  runs: RunRecord[];
  providerStatuses: ProviderStatus[];
  demoWorkspacePath: string;
}

export interface OrbitDeskApi {
  getInitialState(): Promise<InitialState>;
  saveSettings(settings: AppSettings): Promise<AppSettings>;
  checkProviders(): Promise<ProviderStatus[]>;
  runClaudeDoctor(): Promise<ProviderCommandDiagnostic>;
  pickWorkspace(): Promise<string | undefined>;
  pickImages(): Promise<string[]>;
  startRun(input: StartRunInput): Promise<RunRecord>;
  rerun(id: string): Promise<RunRecord>;
  listRuns(): Promise<RunRecord[]>;
  getRun(id: string): Promise<RunRecord | undefined>;
  getGitInfo(workspacePath: string): Promise<GitInfo>;
  openPath(path: string): Promise<string>;
  showItemInFolder(path: string): Promise<void>;
  copyText(text: string): Promise<void>;
  onRunEvent(callback: (event: RunEvent) => void): () => void;
}

const api: OrbitDeskApi = {
  getInitialState: () => ipcRenderer.invoke('app:getInitialState') as Promise<InitialState>,
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings) as Promise<AppSettings>,
  checkProviders: () => ipcRenderer.invoke('providers:check') as Promise<ProviderStatus[]>,
  runClaudeDoctor: () =>
    ipcRenderer.invoke('providers:claudeDoctor') as Promise<ProviderCommandDiagnostic>,
  pickWorkspace: () => ipcRenderer.invoke('dialog:pickWorkspace') as Promise<string | undefined>,
  pickImages: () => ipcRenderer.invoke('dialog:pickImages') as Promise<string[]>,
  startRun: (input) => ipcRenderer.invoke('runs:start', input) as Promise<RunRecord>,
  rerun: (id) => ipcRenderer.invoke('runs:rerun', id) as Promise<RunRecord>,
  listRuns: () => ipcRenderer.invoke('runs:list') as Promise<RunRecord[]>,
  getRun: (id) => ipcRenderer.invoke('runs:get', id) as Promise<RunRecord | undefined>,
  getGitInfo: (workspacePath) =>
    ipcRenderer.invoke('workspace:gitInfo', workspacePath) as Promise<GitInfo>,
  openPath: (path) => ipcRenderer.invoke('shell:openPath', path) as Promise<string>,
  showItemInFolder: (path) =>
    ipcRenderer.invoke('shell:showItemInFolder', path) as Promise<void>,
  copyText: (text) => ipcRenderer.invoke('clipboard:writeText', text) as Promise<void>,
  onRunEvent: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, event: RunEvent): void => callback(event);
    ipcRenderer.on('runs:event', listener);
    return () => ipcRenderer.removeListener('runs:event', listener);
  }
};

contextBridge.exposeInMainWorld('orbitDesk', api);
