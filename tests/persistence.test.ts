import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { PersistenceService } from '../src/main/services/persistence';

describe('persistence compatibility', () => {
  it('migrates legacy provider settings instead of failing startup', async () => {
    const root = await mkdtemp(join(tmpdir(), 'orbit-persist-'));
    await writeFile(
      join(root, 'settings.json'),
      JSON.stringify({
        hasCompletedSetup: true,
        assetProvider: 'codex',
        plannerProvider: 'unknown',
        executorProvider: 'claude',
        reviewerProvider: 'gemini-api',
        kimiEnabled: true
      }),
      'utf8'
    );

    const persistence = new PersistenceService(root);
    await persistence.init();
    const settings = await persistence.getSettings();

    expect(settings.assetProvider).toBe('gemini-manual');
    expect(settings.plannerProvider).toBe('demo');
    expect(settings.executorProvider).toBe('claude');
    expect(settings.reviewerProvider).toBe('gemini-api');
    expect(settings.kimiEnabled).toBe(false);
  });

  it('skips corrupt run records instead of failing the history screen', async () => {
    const root = await mkdtemp(join(tmpdir(), 'orbit-persist-'));
    const persistence = new PersistenceService(root);
    await persistence.init();
    await writeFile(join(root, 'runs', 'bad.json'), '{not-json', 'utf8');

    await expect(persistence.listRuns()).resolves.toEqual([]);
  });
});
