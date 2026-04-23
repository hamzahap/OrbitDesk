import { useState } from 'react';
import type { ReactElement } from 'react';
import type { AppSettings, ProviderStatus } from '../../../shared/schemas';
import { api } from '../api';
import { StatusPill } from '../components/StatusPill';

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
  const [saved, setSaved] = useState(false);

  const save = async (): Promise<void> => {
    const next = await api.saveSettings(draft);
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
              <option value="demo">Demo</option>
              <option value="claude">Claude</option>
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
              <option value="demo">Demo</option>
              <option value="gemini-api">Gemini API</option>
              <option value="gemini-manual">Gemini manual</option>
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
              <option value="demo">Demo</option>
              <option value="codex">Codex</option>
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
              <option value="demo">Demo</option>
              <option value="claude">Claude</option>
              <option value="codex">Codex</option>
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

        <section className="panel">
          <h2>Provider checks</h2>
          <div className="provider-list">
            {providerStatuses.map((provider) => (
              <article key={`${provider.id}-${provider.kind}`}>
                <div>
                  <strong>{provider.label}</strong>
                  <small>{provider.mode ?? provider.kind}</small>
                </div>
                <StatusPill label={provider.available ? 'Ready' : 'Unavailable'} tone={provider.available ? 'good' : 'bad'} />
                {provider.recoveryActions[0] ? <p>{provider.recoveryActions[0]}</p> : null}
              </article>
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}
