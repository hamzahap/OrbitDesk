import { describe, expect, it } from 'vitest';
import { providerHealthStateUi, providerUiState } from '../src/shared/providerUi';

describe('setup wizard provider state mapping', () => {
  it('maps explicit health states to user-facing labels and tones', () => {
    expect(providerHealthStateUi('authenticated', true)).toEqual({
      label: 'Authenticated',
      tone: 'good'
    });
    expect(providerHealthStateUi('ready_manual', true)).toEqual({
      label: 'Ready (manual)',
      tone: 'good'
    });
    expect(providerHealthStateUi('installed', false)).toEqual({
      label: 'Installed',
      tone: 'warn'
    });
    expect(providerHealthStateUi('missing', false)).toEqual({
      label: 'Missing',
      tone: 'bad'
    });
    expect(providerHealthStateUi('misconfigured', false)).toEqual({
      label: 'Misconfigured',
      tone: 'warn'
    });
  });

  it('treats absent status as missing', () => {
    expect(providerUiState()).toEqual({ label: 'Missing', tone: 'bad' });
  });
});
