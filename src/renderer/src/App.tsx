import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import type { AppSettings, ProviderStatus, RunEvent, RunRecord } from '../../shared/schemas';
import { api } from './api';
import { MainScreen } from './screens/MainScreen';
import { SetupWizard } from './screens/SetupWizard';
import { RunDetails } from './screens/RunDetails';
import { HistoryScreen } from './screens/HistoryScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { EmptyState } from './components/EmptyState';

type View = 'main' | 'run' | 'history' | 'settings';

export function App(): ReactElement {
  const [settings, setSettings] = useState<AppSettings | undefined>();
  const [providerStatuses, setProviderStatuses] = useState<ProviderStatus[]>([]);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [demoWorkspacePath, setDemoWorkspacePath] = useState('');
  const [view, setView] = useState<View>('main');
  const [selectedRunId, setSelectedRunId] = useState<string | undefined>();
  const [loadError, setLoadError] = useState<string | undefined>();

  useEffect(() => {
    let active = true;
    void api
      .getInitialState()
      .then((state) => {
        if (!active) {
          return;
        }
        setSettings(state.settings);
        setProviderStatuses(state.providerStatuses);
        setRuns(state.runs);
        setDemoWorkspacePath(state.demoWorkspacePath);
        setSelectedRunId(state.runs[0]?.id);
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(error instanceof Error ? error.message : 'Failed to load app state.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return api.onRunEvent((event: RunEvent) => {
      void refreshRun(event.runId);
    });
  }, []);

  const selectedRun = useMemo(
    () => runs.find((run) => run.id === selectedRunId),
    [runs, selectedRunId]
  );

  const refreshRuns = async (): Promise<void> => {
    setRuns(await api.listRuns());
  };

  const refreshRun = async (runId: string): Promise<void> => {
    const [run, allRuns] = await Promise.all([api.getRun(runId), api.listRuns()]);
    setRuns(run ? allRuns.map((item) => (item.id === run.id ? run : item)) : allRuns);
  };

  const handleRunStarted = (run: RunRecord): void => {
    setSelectedRunId(run.id);
    setRuns((current) => [run, ...current.filter((item) => item.id !== run.id)]);
    setView('run');
    void refreshRun(run.id);
  };

  const handleOpenRun = (run: RunRecord): void => {
    setSelectedRunId(run.id);
    setView('run');
    void refreshRun(run.id);
  };

  const handleSettingsSaved = (nextSettings: AppSettings): void => {
    setSettings(nextSettings);
    void refreshRuns();
  };

  if (loadError) {
    return (
      <div className="app-frame">
        <EmptyState title="Orbit Desk could not start" detail={loadError} />
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="app-frame loading-screen">
        <div className="loading-mark" />
        <span>Loading Orbit Desk</span>
      </div>
    );
  }

  if (!settings.hasCompletedSetup) {
    return (
      <SetupWizard
        settings={settings}
        providerStatuses={providerStatuses}
        onSettingsSaved={setSettings}
        onProvidersChanged={setProviderStatuses}
      />
    );
  }

  return (
    <div className="app-frame">
      <aside className="app-nav">
        <div className="brand-block">
          <div className="brand-icon" aria-hidden="true" />
          <div>
            <strong>Orbit Desk</strong>
            <small>{settings.demoMode ? 'Demo pipeline' : 'Configurable routing'}</small>
          </div>
        </div>
        <nav>
          <button className={view === 'main' ? 'active' : ''} type="button" onClick={() => setView('main')}>
            Run
          </button>
          <button
            className={view === 'history' ? 'active' : ''}
            type="button"
            onClick={() => setView('history')}
          >
            History
          </button>
          <button
            className={view === 'settings' ? 'active' : ''}
            type="button"
            onClick={() => setView('settings')}
          >
            Settings
          </button>
        </nav>
      </aside>

      <main className="content-frame">
        {view === 'main' ? (
          <MainScreen
            settings={settings}
            runs={runs}
            demoWorkspacePath={demoWorkspacePath}
            onRunStarted={handleRunStarted}
            onOpenRun={handleOpenRun}
            onSettingsSaved={handleSettingsSaved}
          />
        ) : null}
        {view === 'run' ? <RunDetails run={selectedRun} onBack={() => setView('main')} /> : null}
        {view === 'history' ? (
          <HistoryScreen runs={runs} onOpenRun={handleOpenRun} onRunStarted={handleRunStarted} />
        ) : null}
        {view === 'settings' ? (
          <SettingsScreen
            settings={settings}
            providerStatuses={providerStatuses}
            onSettingsSaved={handleSettingsSaved}
            onProvidersChanged={setProviderStatuses}
          />
        ) : null}
      </main>
    </div>
  );
}
