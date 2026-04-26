import type { ProviderHealthState, ProviderStatus } from './schemas';

export type ProviderTone = 'good' | 'bad' | 'warn' | 'muted';

export interface ProviderUiState {
  label: string;
  tone: ProviderTone;
}

export function providerUiState(status?: Pick<ProviderStatus, 'state' | 'available'>): ProviderUiState {
  if (!status) {
    return { label: 'Missing', tone: 'bad' };
  }

  return providerHealthStateUi(status.state, status.available);
}

export function providerHealthStateUi(
  state: ProviderHealthState,
  available: boolean
): ProviderUiState {
  switch (state) {
    case 'authenticated':
      return { label: 'Authenticated', tone: 'good' };
    case 'ready_manual':
      return { label: 'Ready (manual)', tone: 'good' };
    case 'installed':
      return { label: 'Installed', tone: available ? 'good' : 'warn' };
    case 'misconfigured':
      return { label: 'Misconfigured', tone: 'warn' };
    case 'missing':
      return { label: 'Missing', tone: 'bad' };
  }
}
