import type { RunRecord } from '../../shared/schemas';

export function formatDate(value?: string): string {
  if (!value) {
    return 'Not yet';
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value));
}

export function fileName(path: string): string {
  return path.split(/[\\/]/u).filter(Boolean).at(-1) ?? path;
}

export function finalSummaryText(run: RunRecord): string {
  const result = run.result;
  if (!result) {
    return run.error ?? 'No final result yet.';
  }

  return [
    result.summary,
    result.changed_files.length ? `Changed files:\n${result.changed_files.join('\n')}` : '',
    result.verification_run.length
      ? `Verification:\n${result.verification_run.join('\n')}`
      : '',
    result.risks.length ? `Risks:\n${result.risks.join('\n')}` : '',
    result.next_steps.length ? `Next steps:\n${result.next_steps.join('\n')}` : ''
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function statusTone(status: string): 'good' | 'bad' | 'warn' | 'muted' {
  if (['succeeded', 'pass', 'available'].includes(status)) {
    return 'good';
  }
  if (['failed', 'issues_found'].includes(status)) {
    return 'bad';
  }
  if (['running', 'waiting', 'queued'].includes(status)) {
    return 'warn';
  }
  return 'muted';
}
