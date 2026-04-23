import type { ReactElement } from 'react';
import type { RunRecord } from '../../../shared/schemas';
import { api } from '../api';
import { EmptyState } from '../components/EmptyState';
import { StatusPill } from '../components/StatusPill';
import { fileName, formatDate, statusTone } from '../utils';

interface HistoryScreenProps {
  runs: RunRecord[];
  onOpenRun(run: RunRecord): void;
  onRunStarted(run: RunRecord): void;
}

export function HistoryScreen({
  runs,
  onOpenRun,
  onRunStarted
}: HistoryScreenProps): ReactElement {
  const rerun = async (id: string): Promise<void> => {
    onRunStarted(await api.rerun(id));
  };

  return (
    <section className="history-shell">
      <div className="section-heading">
        <div>
          <p className="eyebrow">History</p>
          <h1>Past runs</h1>
        </div>
      </div>
      {runs.length ? (
        <div className="run-table">
          {runs.map((run) => (
            <article key={run.id}>
              <div>
                <strong>{run.task}</strong>
                <small>
                  {fileName(run.workspacePath)} · {formatDate(run.createdAt)}
                </small>
              </div>
              <StatusPill label={run.status} tone={statusTone(run.status)} />
              <button className="button ghost compact" type="button" onClick={() => onOpenRun(run)}>
                Open
              </button>
              <button className="button secondary compact" type="button" onClick={() => rerun(run.id)}>
                Re-run
              </button>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState title="No history" detail="Completed and failed runs will be listed here." />
      )}
    </section>
  );
}
