import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import type { AppSettings, GitInfo, RunRecord, StartRunInput } from '../../../shared/schemas';
import { api } from '../api';
import { EmptyState } from '../components/EmptyState';
import { StatusPill } from '../components/StatusPill';
import { fileName, formatDate, statusTone } from '../utils';

const agentProviderOptions: Array<{ value: AppSettings['plannerProvider']; label: string }> = [
  { value: 'demo', label: 'Demo' },
  { value: 'codex', label: 'Codex' },
  { value: 'claude', label: 'Claude' },
  { value: 'gemini-api', label: 'Gemini API' }
];

const assetProviderOptions: Array<{ value: AppSettings['assetProvider']; label: string }> = [
  { value: 'demo', label: 'Demo' },
  { value: 'gemini-api', label: 'Gemini API' },
  { value: 'gemini-manual', label: 'Gemini manual' }
];

interface MainScreenProps {
  settings: AppSettings;
  runs: RunRecord[];
  demoWorkspacePath: string;
  onRunStarted(run: RunRecord): void;
  onOpenRun(run: RunRecord): void;
  onSettingsSaved(settings: AppSettings): void;
}

export function MainScreen({
  settings,
  runs,
  demoWorkspacePath,
  onRunStarted,
  onOpenRun,
  onSettingsSaved
}: MainScreenProps): ReactElement {
  const lastWorkspace = runs.find((run) => run.workspacePath)?.workspacePath;
  const [workspacePath, setWorkspacePath] = useState(lastWorkspace ?? demoWorkspacePath);
  const [task, setTask] = useState(
    settings.demoMode
      ? 'Add a short project note and generate a simple reference image for the workspace.'
      : ''
  );
  const [imagePaths, setImagePaths] = useState<string[]>([]);
  const [options, setOptions] = useState({ planOnly: false, autoAssets: true, autoReview: true });
  const [gitInfo, setGitInfo] = useState<GitInfo | undefined>();
  const [isStarting, setIsStarting] = useState(false);
  const [pipelineSaving, setPipelineSaving] = useState(false);

  useEffect(() => {
    if (!workspacePath) {
      setGitInfo(undefined);
      return;
    }
    let active = true;
    void api.getGitInfo(workspacePath).then((info) => {
      if (active) {
        setGitInfo(info);
      }
    });
    return () => {
      active = false;
    };
  }, [workspacePath]);

  const recentTasks = useMemo(() => runs.slice(0, 5), [runs]);

  const chooseWorkspace = async (): Promise<void> => {
    const selected = await api.pickWorkspace();
    if (selected) {
      setWorkspacePath(selected);
    }
  };

  const attachImages = async (): Promise<void> => {
    const selected = await api.pickImages();
    setImagePaths((current) => [...new Set([...current, ...selected])]);
  };

  const savePipelineSetting = async <Key extends keyof Pick<
    AppSettings,
    'plannerProvider' | 'assetProvider' | 'executorProvider' | 'reviewerProvider'
  >>(
    key: Key,
    value: AppSettings[Key]
  ): Promise<void> => {
    setPipelineSaving(true);
    try {
      onSettingsSaved(await api.saveSettings({ ...settings, [key]: value }));
    } finally {
      setPipelineSaving(false);
    }
  };

  const startRun = async (): Promise<void> => {
    setIsStarting(true);
    try {
      const input: StartRunInput = {
        workspacePath,
        task,
        imagePaths,
        options
      };
      onRunStarted(await api.startRun(input));
    } finally {
      setIsStarting(false);
    }
  };

  const canStart = Boolean(workspacePath && task.trim()) && !isStarting;
  const pipelineModeLabel = settings.demoMode
    ? 'Demo mode'
    : [settings.plannerProvider, settings.executorProvider, settings.reviewerProvider].every(
          (provider) => provider === 'demo'
        )
      ? 'Demo routed'
      : 'Custom routing';

  return (
    <div className="main-grid">
      <section className="workspace-column">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Workspace</p>
            <h1>Run a local orchestration task</h1>
          </div>
          <StatusPill
            label={pipelineModeLabel}
            tone={settings.demoMode || pipelineModeLabel === 'Demo routed' ? 'warn' : 'good'}
          />
        </div>

        <div className="panel composer">
          <label className="field">
            <span>Workspace folder</span>
            <div className="input-row">
              <input value={workspacePath} onChange={(event) => setWorkspacePath(event.target.value)} />
              <button className="button secondary" type="button" onClick={chooseWorkspace}>
                Browse
              </button>
            </div>
          </label>
          {settings.demoMode ? (
            <button
              className="button ghost compact"
              type="button"
              onClick={() => setWorkspacePath(demoWorkspacePath)}
            >
              Use sample workspace
            </button>
          ) : null}

          <label className="field">
            <span>Task</span>
            <textarea
              value={task}
              onChange={(event) => setTask(event.target.value)}
              placeholder="Describe the repo change or analysis you want."
              rows={5}
            />
          </label>

          <section className="pipeline-board" aria-label="Pipeline routing">
            <div className="pipeline-board-header">
              <div>
                <strong>Pipeline routing</strong>
                <small>
                  Choose the provider for each phase. Media assets require Gemini API or manual mode.
                </small>
              </div>
              {pipelineSaving ? <StatusPill label="Saving" tone="warn" /> : null}
            </div>
            <div className="pipeline-steps">
              <PipelineSelect
                label="Plan"
                value={settings.plannerProvider}
                options={agentProviderOptions}
                onChange={(value) => void savePipelineSetting('plannerProvider', value)}
              />
              <PipelineSelect
                label="Assets"
                value={settings.assetProvider}
                options={assetProviderOptions}
                onChange={(value) => void savePipelineSetting('assetProvider', value)}
              />
              <PipelineSelect
                label="Execute"
                value={settings.executorProvider}
                options={agentProviderOptions}
                onChange={(value) => void savePipelineSetting('executorProvider', value)}
              />
              <PipelineSelect
                label="Review"
                value={settings.reviewerProvider}
                options={agentProviderOptions}
                onChange={(value) => void savePipelineSetting('reviewerProvider', value)}
              />
            </div>
          </section>

          <div className="toggle-row option-toggles">
            <label>
              <input
                type="checkbox"
                checked={options.planOnly}
                onChange={(event) =>
                  setOptions((current) => ({ ...current, planOnly: event.target.checked }))
                }
              />
              Plan only
            </label>
            <label>
              <input
                type="checkbox"
                checked={options.autoAssets}
                onChange={(event) =>
                  setOptions((current) => ({ ...current, autoAssets: event.target.checked }))
                }
              />
              Auto assets
            </label>
            <label>
              <input
                type="checkbox"
                checked={options.autoReview}
                onChange={(event) =>
                  setOptions((current) => ({ ...current, autoReview: event.target.checked }))
                }
              />
              Auto review
            </label>
          </div>

          <div className="attachment-row">
            <button className="button secondary" type="button" onClick={attachImages}>
              Attach reference images
            </button>
            <span className="muted">{imagePaths.length} attached</span>
          </div>
          {imagePaths.length ? (
            <ul className="chip-list">
              {imagePaths.map((path) => (
                <li key={path}>
                  {fileName(path)}
                  <button
                    type="button"
                    aria-label={`Remove ${fileName(path)}`}
                    onClick={() =>
                      setImagePaths((current) => current.filter((candidate) => candidate !== path))
                    }
                  >
                    x
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <button className="button primary run-button" type="button" disabled={!canStart} onClick={startRun}>
            {isStarting ? 'Starting...' : 'Start run'}
          </button>
        </div>
      </section>

      <aside className="side-column">
        <section className="panel">
          <div className="row between">
            <h2>Git status</h2>
            <StatusPill label={gitInfo?.isRepo ? 'Repo' : 'No repo'} tone={gitInfo?.isRepo ? 'good' : 'muted'} />
          </div>
          {gitInfo?.isRepo ? (
            <>
              <p className="muted">Branch: {gitInfo.branch}</p>
              <pre className="mini-log">
                {gitInfo.statusShort.length ? gitInfo.statusShort.join('\n') : 'Working tree clean'}
              </pre>
            </>
          ) : (
            <p className="muted">{gitInfo?.error ?? 'Git metadata will appear for repositories.'}</p>
          )}
        </section>

        <section className="panel">
          <h2>Recent tasks</h2>
          {recentTasks.length ? (
            <div className="recent-list">
              {recentTasks.map((run) => (
                <button key={run.id} type="button" onClick={() => onOpenRun(run)}>
                  <span>{run.task}</span>
                  <small>
                    {formatDate(run.createdAt)} - {run.status}
                  </small>
                  <StatusPill label={run.status} tone={statusTone(run.status)} />
                </button>
              ))}
            </div>
          ) : (
            <EmptyState title="No runs yet" detail="Your recent orchestration tasks will appear here." />
          )}
        </section>
      </aside>
    </div>
  );
}

function PipelineSelect<Value extends string>({
  label,
  value,
  options,
  onChange
}: {
  label: string;
  value: Value;
  options: Array<{ value: Value; label: string }>;
  onChange(value: Value): void;
}): ReactElement {
  return (
    <label className="pipeline-step">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as Value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
