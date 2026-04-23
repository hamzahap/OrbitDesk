import type { ReactElement } from 'react';
import type { AppSettings, ProviderStatus } from '../../../shared/schemas';
import { StatusPill } from '../components/StatusPill';
import { api } from '../api';

interface SetupWizardProps {
  settings: AppSettings;
  providerStatuses: ProviderStatus[];
  onSettingsSaved(settings: AppSettings): void;
  onProvidersChanged(statuses: ProviderStatus[]): void;
}

export function SetupWizard({
  settings,
  providerStatuses,
  onSettingsSaved,
  onProvidersChanged
}: SetupWizardProps): ReactElement {
  const codex = providerStatuses.find((provider) => provider.id === 'codex' && provider.kind === 'executor');
  const claude = providerStatuses.find((provider) => provider.id === 'claude' && provider.kind === 'planner');
  const geminiApi = providerStatuses.find((provider) => provider.id === 'gemini-api');
  const geminiManual = providerStatuses.find((provider) => provider.id === 'gemini-manual');

  const refresh = async (): Promise<void> => {
    onProvidersChanged(await api.checkProviders());
  };

  const continueDemo = async (): Promise<void> => {
    onSettingsSaved(
      await api.saveSettings({
        ...settings,
        hasCompletedSetup: true,
        demoMode: true,
        plannerProvider: 'demo',
        assetProvider: 'demo',
        executorProvider: 'demo',
        reviewerProvider: 'demo'
      })
    );
  };

  const useDetected = async (): Promise<void> => {
    onSettingsSaved(
      await api.saveSettings({
        ...settings,
        hasCompletedSetup: true,
        demoMode: false,
        plannerProvider: claude?.available ? 'claude' : 'demo',
        assetProvider: geminiApi?.available ? 'gemini-api' : 'gemini-manual',
        executorProvider: codex?.available ? 'codex' : 'demo',
        reviewerProvider: claude?.available ? 'claude' : codex?.available ? 'codex' : 'demo'
      })
    );
  };

  return (
    <main className="setup-shell">
      <section className="setup-hero">
        <div>
          <p className="eyebrow">First-run setup</p>
          <h1>Orbit Desk</h1>
          <p>
            Connect local CLIs when they are available, or continue in demo mode with mock
            providers and a sample workspace.
          </p>
        </div>
        <div className="orbital-mark" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </section>

      <section className="setup-grid">
        <ProviderCheck title="Codex executor" status={codex} />
        <ProviderCheck title="Claude planner/reviewer" status={claude} />
        <ProviderCheck
          title="Gemini assets"
          status={geminiApi?.available ? geminiApi : geminiManual}
          detail={
            geminiApi?.available
              ? 'API mode will keep the key in the main process.'
              : 'Manual mode is available without API credentials.'
          }
        />
      </section>

      <div className="setup-actions">
        <button className="button ghost" type="button" onClick={refresh}>
          Refresh checks
        </button>
        <button className="button secondary" type="button" onClick={continueDemo}>
          Continue in demo mode
        </button>
        <button className="button primary" type="button" onClick={useDetected}>
          Use detected providers
        </button>
      </div>
    </main>
  );
}

function ProviderCheck({
  title,
  status,
  detail
}: {
  title: string;
  status?: ProviderStatus;
  detail?: string;
}): ReactElement {
  const tone = status?.available ? 'good' : 'bad';
  return (
    <article className="panel provider-check">
      <div className="row between">
        <h2>{title}</h2>
        <StatusPill label={status?.available ? 'Ready' : 'Needs setup'} tone={tone} />
      </div>
      <dl className="check-list">
        <div>
          <dt>Installed</dt>
          <dd>{status?.installed ? 'Yes' : 'No'}</dd>
        </div>
        <div>
          <dt>Authenticated</dt>
          <dd>{status?.authenticated ? 'Yes' : 'No'}</dd>
        </div>
        {status?.version ? (
          <div>
            <dt>Version</dt>
            <dd>{status.version}</dd>
          </div>
        ) : null}
      </dl>
      <p className="muted">{detail ?? status?.recoveryActions[0] ?? 'No action required.'}</p>
    </article>
  );
}
