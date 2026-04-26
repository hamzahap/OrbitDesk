import type { ReactElement } from 'react';
import type { AppSettings, ProviderStatus } from '../../../shared/schemas';
import { ProviderDiagnosticsCard } from '../components/ProviderDiagnosticsCard';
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
  const geminiApi = providerStatuses.find((provider) => provider.id === 'gemini-api' && provider.kind === 'asset');
  const geminiManual = providerStatuses.find((provider) => provider.id === 'gemini-manual');
  const gemini = settings.assetProvider === 'gemini-api' ? geminiApi : geminiManual;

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
        <ProviderDiagnosticsCard title="Codex CLI roles" status={codex} />
        <ProviderDiagnosticsCard title="Claude CLI roles" status={claude} showDoctor />
        <ProviderDiagnosticsCard
          title="Gemini assets"
          status={gemini ?? (geminiApi?.available ? geminiApi : geminiManual)}
          detail={
            geminiApi?.available
              ? 'API mode will keep the key in the main process.'
              : `Current mode: ${settings.assetProvider === 'gemini-api' ? 'api' : 'manual'}. Manual mode is ready without API credentials.`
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
