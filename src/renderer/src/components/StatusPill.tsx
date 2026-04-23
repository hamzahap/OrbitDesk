import type { ReactElement } from 'react';

interface StatusPillProps {
  label: string;
  tone?: 'good' | 'bad' | 'warn' | 'muted';
}

export function StatusPill({ label, tone = 'muted' }: StatusPillProps): ReactElement {
  return <span className={`status-pill ${tone}`}>{label}</span>;
}
