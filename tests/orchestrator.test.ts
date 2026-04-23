import { mkdir, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../src/shared/schemas';
import { DefaultProviderRegistry } from '../src/main/providers/registry';
import { OrchestratorService } from '../src/main/services/orchestrator';
import { PersistenceService } from '../src/main/services/persistence';

describe('orchestrator state transitions', () => {
  it('runs the demo pipeline to success', async () => {
    const root = await mkdtemp(join(tmpdir(), 'orbit-orchestrator-'));
    const workspace = join(root, 'workspace');
    await mkdir(workspace, { recursive: true });

    const persistence = new PersistenceService(join(root, 'app-data'));
    await persistence.init();
    await persistence.saveSettings({
      ...defaultSettings(),
      hasCompletedSetup: true,
      demoMode: true
    });

    const orchestrator = new OrchestratorService(
      persistence,
      new DefaultProviderRegistry()
    );

    const started = await orchestrator.startRun({
      workspacePath: workspace,
      task: 'Create an image asset and add a project note.',
      imagePaths: [],
      options: { planOnly: false, autoAssets: true, autoReview: true }
    });

    const finished = await orchestrator.waitForRun(started.id);

    expect(finished?.status).toBe('succeeded');
    expect(finished?.steps.map((step) => step.status)).toEqual([
      'succeeded',
      'succeeded',
      'succeeded',
      'succeeded'
    ]);
    expect(finished?.assets).toHaveLength(1);
    expect(finished?.result?.changed_files).toContain('orbit-desk-demo-output.md');
  });
});
