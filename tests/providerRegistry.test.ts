import { describe, expect, it } from 'vitest';
import { DefaultProviderRegistry } from '../src/main/providers/registry';
import { defaultSettings, type AppSettings } from '../src/shared/schemas';

describe('provider registry role routing', () => {
  it('routes planner, executor, reviewer, and assets independently', () => {
    const registry = new DefaultProviderRegistry();
    const bundle = registry.getBundle(
      settings({
        demoMode: false,
        plannerProvider: 'codex',
        assetProvider: 'gemini-manual',
        executorProvider: 'claude',
        reviewerProvider: 'gemini-api'
      })
    );

    expect(bundle.planner.id).toBe('codex');
    expect(bundle.asset.id).toBe('gemini-manual');
    expect(bundle.executor.id).toBe('claude');
    expect(bundle.reviewer.id).toBe('gemini-api');
  });

  it('keeps demo mode fully mocked regardless of selected providers', () => {
    const registry = new DefaultProviderRegistry();
    const bundle = registry.getBundle(
      settings({
        demoMode: true,
        plannerProvider: 'codex',
        assetProvider: 'gemini-api',
        executorProvider: 'claude',
        reviewerProvider: 'gemini-api'
      })
    );

    expect(bundle.planner.id).toBe('demo');
    expect(bundle.asset.id).toBe('demo');
    expect(bundle.executor.id).toBe('demo');
    expect(bundle.reviewer.id).toBe('demo');
  });
});

function settings(overrides: Partial<AppSettings>): AppSettings {
  return { ...defaultSettings(), ...overrides };
}
