import { useState } from 'react';
import type { ReactElement } from 'react';
import type { AppSettings, ProviderStatus } from '../../../shared/schemas';
import { api } from '../api';
import { ProviderDiagnosticsCard } from '../components/ProviderDiagnosticsCard';
import { StatusPill } from '../components/StatusPill';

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

interface SettingsScreenProps {
  settings: AppSettings;
  providerStatuses: ProviderStatus[];
  onSettingsSaved(settings: AppSettings): void;
  onProvidersChanged(statuses: ProviderStatus[]): void;
}

export function SettingsScreen({
  settings,
  providerStatuses,
  onSettingsSaved,
  onProvidersChanged
}: SettingsScreenProps): ReactElement {
  const [draft, setDraft] = useState(settings);
  const [geminiApiKeyDraft, setGeminiApiKeyDraft] = useState('');
  const [saved, setSaved] = useState(false);

  const save = async (): Promise<void> => {
    const next = await api.saveSettings({
      ...draft,
      geminiApiKey: geminiApiKeyDraft.trim() || undefined
    });
    setGeminiApiKeyDraft('');
    onSettingsSaved(next);
    setSaved(true);
  };

  const refresh = async (): Promise<void> => {
    onProvidersChanged(await api.checkProviders());
  };

  return (
    <section className="settings-shell">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Settings</p>
          <h1>Providers and local defaults</h1>
        </div>
        {saved ? <StatusPill label="Saved" tone="good" /> : null}
      </div>

      <div className="settings-grid">
        <section className="panel settings-form">
          <label className="toggle-line">
            <input
              type="checkbox"
              checked={draft.demoMode}
              onChange={(event) => setDraft({ ...draft, demoMode: event.target.checked })}
            />
            Demo mode
          </label>

          <label className="field">
            <span>Planner provider</span>
            <select
              value={draft.plannerProvider}
              onChange={(event) =>
                setDraft({ ...draft, plannerProvider: event.target.value as AppSettings['plannerProvider'] })
              }
            >
              {agentProviderOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Asset provider</span>
            <select
              value={draft.assetProvider}
              onChange={(event) =>
                setDraft({ ...draft, assetProvider: event.target.value as AppSettings['assetProvider'] })
              }
            >
              {assetProviderOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Executor provider</span>
            <select
              value={draft.executorProvider}
              onChange={(event) =>
                setDraft({ ...draft, executorProvider: event.target.value as AppSettings['executorProvider'] })
              }
            >
              {agentProviderOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Reviewer provider</span>
            <select
              value={draft.reviewerProvider}
              onChange={(event) =>
                setDraft({ ...draft, reviewerProvider: event.target.value as AppSettings['reviewerProvider'] })
              }
            >
              {agentProviderOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Codex binary path</span>
            <input
              value={draft.codexBinaryPath}
              onChange={(event) => setDraft({ ...draft, codexBinaryPath: event.target.value })}
            />
          </label>

          <label className="field">
            <span>Claude binary path</span>
            <input
              value={draft.claudeBinaryPath}
              onChange={(event) => setDraft({ ...draft, claudeBinaryPath: event.target.value })}
            />
          </label>

          <label className="field">
            <span>Gemini API key</span>
            <input
              type="password"
              value={geminiApiKeyDraft}
              onChange={(event) => setGeminiApiKeyDraft(event.target.value)}
              placeholder="Leave blank to keep the saved key or use environment variables"
              autoComplete="off"
            />
            <small>
              Saved in app-data and used only by the Electron main process. The renderer never receives
              the existing key.
            </small>
          </label>

          <label className="field">
            <span>Default text model</span>
            <input
              value={draft.defaultTextModel}
              onChange={(event) => setDraft({ ...draft, defaultTextModel: event.target.value })}
            />
          </label>

          <label className="field">
            <span>Default image model</span>
            <input
              value={draft.defaultImageModel}
              onChange={(event) => setDraft({ ...draft, defaultImageModel: event.target.value })}
            />
          </label>

          <label className="field">
            <span>Default video model</span>
            <input
              value={draft.defaultVideoModel}
              onChange={(event) => setDraft({ ...draft, defaultVideoModel: event.target.value })}
            />
          </label>

          <label className="field">
            <span>Sandbox mode</span>
            <select
              value={draft.sandboxMode}
              onChange={(event) =>
                setDraft({ ...draft, sandboxMode: event.target.value as AppSettings['sandboxMode'] })
              }
            >
              <option value="workspace-write">workspace-write</option>
              <option value="read-only">read-only</option>
            </select>
            <small>Codex execution uses workspace-write in v1; review runs use read-only.</small>
          </label>

          <label className="field">
            <span>Manual asset folder</span>
            <input
              value={draft.manualAssetFolder}
              onChange={(event) => setDraft({ ...draft, manualAssetFolder: event.target.value })}
            />
          </label>

          <p className="settings-note">
            Gemini API keys are read in the Electron main process from `GOOGLE_API_KEY`,
            `GEMINI_API_KEY`, or app-data settings. Raw keys are not shown in the renderer.
          </p>

          <label className="toggle-line disabled">
            <input type="checkbox" checked={draft.kimiEnabled} disabled readOnly />
            Kimi provider placeholder
          </label>

          <div className="row">
            <button className="button primary" type="button" onClick={save}>
              Save settings
            </button>
            <button className="button secondary" type="button" onClick={refresh}>
              Refresh provider checks
            </button>
          </div>
        </section>

        <section className="provider-checks-column">
          <h2>Provider checks</h2>
          <div className="provider-diagnostics-list">
            {providerStatuses.map((provider) => (
              <ProviderDiagnosticsCard
                key={`${provider.id}-${provider.kind}`}
                status={provider}
                showDoctor={provider.id === 'claude'}
              />
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}
