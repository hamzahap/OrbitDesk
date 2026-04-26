import { useState } from 'react';
import type { ReactElement } from 'react';
import type { ProviderCommandDiagnostic, ProviderStatus } from '../../../shared/schemas';
import { providerUiState } from '../../../shared/providerUi';
import { api } from '../api';
import { StatusPill } from './StatusPill';

interface ProviderDiagnosticsCardProps {
  title?: string;
  status?: ProviderStatus;
  detail?: string;
  showDoctor?: boolean;
}

export function ProviderDiagnosticsCard({
  title,
  status,
  detail,
  showDoctor = false
}: ProviderDiagnosticsCardProps): ReactElement {
  const uiState = providerUiState(status);
  const [doctor, setDoctor] = useState<ProviderCommandDiagnostic | undefined>();
  const [isRunningDoctor, setIsRunningDoctor] = useState(false);

  const runDoctor = async (): Promise<void> => {
    setIsRunningDoctor(true);
    try {
      setDoctor(await api.runClaudeDoctor());
    } finally {
      setIsRunningDoctor(false);
    }
  };

  return (
    <article className="panel provider-check">
      <div className="row between">
        <h2>{title ?? status?.label ?? 'Provider'}</h2>
        <StatusPill label={uiState.label} tone={uiState.tone} />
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
        <div>
          <dt>Mode</dt>
          <dd>{status?.mode ?? 'n/a'}</dd>
        </div>
        {status?.version ? (
          <div>
            <dt>Version</dt>
            <dd>{status.version}</dd>
          </div>
        ) : null}
      </dl>

      <p className="muted">{detail ?? status?.diagnostics?.hint ?? status?.recoveryActions[0] ?? 'No action required.'}</p>

      <div className="diagnostics-grid">
        <DiagnosticLine label="Resolved path" value={status?.diagnostics?.resolvedExecutablePath ?? 'n/a'} />
        <DiagnosticLine label="Path source" value={status?.diagnostics?.resolvedPathSource ?? 'n/a'} />
        <DiagnosticLine label="Env source" value={status?.diagnostics?.environmentSource ?? 'n/a'} />
        <DiagnosticLine label="Key source" value={status?.diagnostics?.keySource ?? 'n/a'} />
        <DiagnosticLine
          label="Version exit"
          value={formatExit(status?.diagnostics?.versionCheck)}
        />
        <DiagnosticLine label="Auth exit" value={formatExit(status?.diagnostics?.authCheck)} />
      </div>

      {status?.diagnostics?.versionCheck ? (
        <CommandBlock title="Version check" command={status.diagnostics.versionCheck} />
      ) : null}
      {status?.diagnostics?.authCheck ? (
        <CommandBlock title="Auth check" command={status.diagnostics.authCheck} />
      ) : null}

      {status?.diagnostics?.warnings.length ? (
        <ul className="warning-list">
          {status.diagnostics.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}

      {showDoctor ? (
        <div className="doctor-area">
          <button className="button secondary compact" type="button" onClick={runDoctor} disabled={isRunningDoctor}>
            {isRunningDoctor ? 'Running doctor...' : 'Run doctor'}
          </button>
          {doctor ? <CommandBlock title="Claude doctor" command={doctor} expanded /> : null}
        </div>
      ) : null}
    </article>
  );
}

function DiagnosticLine({ label, value }: { label: string; value: string }): ReactElement {
  return (
    <div>
      <span>{label}</span>
      <code title={value}>{value}</code>
    </div>
  );
}

function CommandBlock({
  title,
  command,
  expanded = false
}: {
  title: string;
  command: ProviderCommandDiagnostic;
  expanded?: boolean;
}): ReactElement {
  return (
    <details className="command-details" open={expanded}>
      <summary>{title}: {command.attemptedCommand}</summary>
      <pre>{shortOutput(command)}</pre>
    </details>
  );
}

function formatExit(command?: ProviderCommandDiagnostic): string {
  if (!command) {
    return 'not run';
  }
  return command.exitCode === null ? 'null' : String(command.exitCode);
}

function shortOutput(command: ProviderCommandDiagnostic): string {
  const stdout = command.stdout.trim() || '[empty stdout]';
  const stderr = command.stderr.trim() || '[empty stderr]';
  return [`exit: ${formatExit(command)}`, `stdout:\n${stdout}`, `stderr:\n${stderr}`].join('\n\n');
}
