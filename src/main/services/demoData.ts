import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import {
  defaultSettings,
  initialSteps,
  type AppSettings,
  type RunRecord
} from '../../shared/schemas';
import type { PersistenceService } from './persistence';

export async function ensureDemoData(persistence: PersistenceService): Promise<string> {
  const workspacePath = join(persistence.rootPath, 'demo-workspace');
  await mkdir(workspacePath, { recursive: true });
  await writeFile(
    join(workspacePath, 'README.md'),
    [
      '# Orbit Desk Sample Workspace',
      '',
      'This small fixture lets demo mode run without external providers.',
      '',
      '- The mock planner creates a structured plan.',
      '- The mock executor writes `orbit-desk-demo-output.md`.',
      '- The mock reviewer produces a pass verdict.',
      ''
    ].join('\n'),
    'utf8'
  );

  const settings = await persistence.getSettings();
  await seedSettingsIfNeeded(settings, persistence);
  await seedRunIfNeeded(workspacePath, persistence);
  return workspacePath;
}

async function seedSettingsIfNeeded(
  settings: AppSettings,
  persistence: PersistenceService
): Promise<void> {
  if (settings.hasCompletedSetup) {
    return;
  }
  await persistence.saveSettings({
    ...defaultSettings(),
    hasCompletedSetup: false,
    demoMode: true
  });
}

async function seedRunIfNeeded(
  workspacePath: string,
  persistence: PersistenceService
): Promise<void> {
  const runs = await persistence.listRuns();
  if (runs.length > 0) {
    return;
  }

  const id = `demo-${randomUUID()}`;
  const createdAt = new Date(Date.now() - 60_000).toISOString();
  const assetPath = join(workspacePath, '.orbitdesk', 'generated', 'demo-asset.svg');
  await mkdir(join(workspacePath, '.orbitdesk', 'generated'), { recursive: true });
  await writeFile(
    assetPath,
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#12161f"/><circle cx="238" cy="172" r="62" fill="#77d7c8"/><circle cx="386" cy="194" r="78" fill="#d96f5d"/></svg>',
    'utf8'
  );

  const run: RunRecord = {
    id,
    status: 'succeeded',
    workspacePath,
    task: 'Demo: add a short project note and generate a reference image.',
    imagePaths: [],
    options: { planOnly: false, autoAssets: true, autoReview: true },
    createdAt,
    updatedAt: createdAt,
    completedAt: new Date(Date.now() - 45_000).toISOString(),
    recoveryActions: [],
    steps: initialSteps().map((step) => ({ ...step, status: 'succeeded' })),
    plan: {
      route: 'assets_then_executor',
      asset_tasks: [
        {
          kind: 'image',
          prompt: 'Create a simple visual reference for the Orbit Desk demo.',
          output_path: '.orbitdesk/generated/demo-asset.svg'
        }
      ],
      execution_prompt: 'Create a demo output file in the sample workspace.',
      verification: ['demo verification'],
      notes: 'Canned successful run for first launch.'
    },
    assets: [
      {
        id: randomUUID(),
        kind: 'image',
        prompt: 'Create a simple visual reference for the Orbit Desk demo.',
        outputPath: '.orbitdesk/generated/demo-asset.svg',
        absolutePath: assetPath,
        previewUrl: pathToFileURL(assetPath).toString(),
        provider: 'demo',
        status: 'generated'
      }
    ],
    result: {
      summary: 'Demo run completed and wrote a sample workspace file.',
      changed_files: ['orbit-desk-demo-output.md'],
      verification_run: ['demo verification'],
      risks: ['This run is canned for demonstration.'],
      next_steps: ['Start a new run from the main screen.']
    },
    review: {
      summary: 'Demo review passed.',
      verdict: 'pass',
      issues: [],
      risks: ['Mock review only.'],
      next_steps: []
    },
    gitBefore: { isRepo: false, statusShort: [] },
    gitAfter: { isRepo: false, statusShort: [] },
    events: []
  };

  await persistence.saveRun(run);
}
