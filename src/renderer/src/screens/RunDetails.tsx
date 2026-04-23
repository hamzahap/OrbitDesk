import type { ReactElement } from 'react';
import type { ManualAssetWaitingData, RunEvent, RunRecord } from '../../../shared/schemas';
import { manualAssetWaitingDataSchema } from '../../../shared/schemas';
import { api } from '../api';
import { EmptyState } from '../components/EmptyState';
import { StatusPill } from '../components/StatusPill';
import { fileName, finalSummaryText, formatDate, statusTone } from '../utils';

interface RunDetailsProps {
  run?: RunRecord;
  onBack(): void;
}

export function RunDetails({ run, onBack }: RunDetailsProps): ReactElement {
  if (!run) {
    return (
      <section className="details-shell">
        <button className="button ghost" type="button" onClick={onBack}>
          Back
        </button>
        <EmptyState title="Run not found" detail="The selected run could not be loaded." />
      </section>
    );
  }

  const manualEvents = run.events
    .filter((event) => event.type === 'manual_asset_waiting')
    .map((event) => ({ event, data: manualAssetWaitingDataSchema.safeParse(event.data) }))
    .filter((item): item is { event: RunEvent; data: { success: true; data: ManualAssetWaitingData } } => item.data.success);

  const copyPrompt = async (): Promise<void> => {
    await api.copyText(run.plan?.execution_prompt ?? run.task);
  };

  const copySummary = async (): Promise<void> => {
    await api.copyText(finalSummaryText(run));
  };

  return (
    <div className="details-shell">
      <header className="details-header">
        <button className="button ghost" type="button" onClick={onBack}>
          Back
        </button>
        <div>
          <p className="eyebrow">{formatDate(run.createdAt)}</p>
          <h1>{run.task}</h1>
        </div>
        <StatusPill label={run.status} tone={statusTone(run.status)} />
      </header>

      {run.error ? (
        <section className="panel error-panel">
          <h2>Recovery</h2>
          <p>{run.error}</p>
          {run.recoveryActions.length ? (
            <ul>
              {run.recoveryActions.map((action) => (
                <li key={action}>{action}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      <div className="details-grid">
        <section className="panel">
          <h2>Timeline</h2>
          <ol className="timeline">
            {run.steps.map((step) => (
              <li key={step.id} className={step.status}>
                <span />
                <div>
                  <strong>{step.label}</strong>
                  <small>{step.detail ?? step.status}</small>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="panel">
          <div className="row between">
            <h2>Actions</h2>
          </div>
          <div className="action-grid">
            <button className="button secondary" type="button" onClick={copyPrompt}>
              Copy prompt
            </button>
            <button className="button secondary" type="button" onClick={() => void api.openPath(run.workspacePath)}>
              Open workspace
            </button>
            {manualEvents[0] ? (
              <button
                className="button secondary"
                type="button"
                onClick={() => void api.openPath(manualEvents[0].data.data.manualFolder)}
              >
                Open manual asset folder
              </button>
            ) : null}
            <button className="button secondary" type="button" onClick={copySummary}>
              Copy final summary
            </button>
          </div>
        </section>
      </div>

      {manualEvents.length ? (
        <section className="panel manual-panel">
          <h2>Manual Gemini assets</h2>
          {manualEvents.map(({ event, data }) => (
            <article key={event.id} className="manual-card">
              <div>
                <strong>Prompt for Gemini</strong>
                <p>{data.data.prompt}</p>
                <small>Save as {data.data.expectedFileName}</small>
              </div>
              <div className="action-grid compact-actions">
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => void api.copyText(data.data.prompt)}
                >
                  Copy prompt
                </button>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => void api.openPath(data.data.manualFolder)}
                >
                  Open folder
                </button>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      <section className="split-grid">
        <div className="panel">
          <h2>Structured plan</h2>
          {run.plan ? (
            <pre className="json-panel">{JSON.stringify(run.plan, null, 2)}</pre>
          ) : (
            <EmptyState title="No plan yet" detail="Planner output will appear once the first step completes." />
          )}
        </div>

        <div className="panel">
          <h2>Logs and events</h2>
          {run.events.length ? (
            <div className="event-log">
              {[...run.events].reverse().map((event) => (
                <article key={event.id}>
                  <small>{formatDate(event.timestamp)}</small>
                  <span>{event.message}</span>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState title="No live events" detail="Provider logs will stream here during a run." />
          )}
        </div>
      </section>

      <section className="panel">
        <h2>Generated assets</h2>
        {run.assets.length ? (
          <div className="asset-grid">
            {run.assets.map((asset) => (
              <article key={asset.id} className="asset-tile">
                {asset.previewUrl && asset.kind === 'image' ? (
                  <img src={asset.previewUrl} alt={fileName(asset.outputPath)} />
                ) : (
                  <div className="asset-placeholder">{asset.kind}</div>
                )}
                <div>
                  <strong>{fileName(asset.outputPath)}</strong>
                  <small>{asset.provider}</small>
                </div>
                <button
                  className="button ghost compact"
                  type="button"
                  onClick={() => void api.showItemInFolder(asset.absolutePath)}
                >
                  Open generated asset
                </button>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState title="No assets generated" detail="Asset previews will appear here when a run creates them." />
        )}
      </section>

      <section className="split-grid">
        <div className="panel">
          <h2>Changed files</h2>
          {run.result?.changed_files.length ? (
            <ul className="plain-list">
              {run.result.changed_files.map((file) => (
                <li key={file}>{file}</li>
              ))}
            </ul>
          ) : run.gitAfter?.statusShort.length ? (
            <pre className="mini-log">{run.gitAfter.statusShort.join('\n')}</pre>
          ) : (
            <EmptyState title="No changed files" detail="Codex result or git status will populate this section." />
          )}
        </div>

        <div className="panel">
          <h2>Verification</h2>
          {run.result?.verification_run.length ? (
            <ul className="plain-list">
              {run.result.verification_run.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No verification recorded" detail="The executor will report commands or checks here." />
          )}
        </div>
      </section>

      <section className="panel final-panel">
        <h2>Final summary</h2>
        <p>{run.result?.summary ?? 'Waiting for final result.'}</p>
        {run.review ? (
          <div className="review-box">
            <StatusPill label={run.review.verdict} tone={statusTone(run.review.verdict)} />
            <span>{run.review.summary}</span>
          </div>
        ) : null}
        <SummaryList title="Risks" items={run.result?.risks ?? []} />
        <SummaryList title="Next steps" items={run.result?.next_steps ?? []} />
      </section>
    </div>
  );
}

function SummaryList({ title, items }: { title: string; items: string[] }): ReactElement | null {
  if (!items.length) {
    return null;
  }
  return (
    <div>
      <h3>{title}</h3>
      <ul className="plain-list">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
