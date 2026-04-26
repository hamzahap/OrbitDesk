import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import type {
  AssetProvider,
  ExecutorInput,
  ExecutorProvider,
  PlannerInput,
  PlannerProvider,
  ProviderContext,
  ReviewerInput,
  ReviewerProvider
} from './types';
import type {
  AppSettings,
  AssetTask,
  CodexResult,
  PlannerOutput,
  ProviderStatus,
  ReviewResult,
  RunAsset
} from '../../shared/schemas';
import { resolveInside } from '../utils/safePath';

const demoStatus = (
  id: string,
  label: string,
  kind: ProviderStatus['kind']
): ProviderStatus => ({
  id,
  label,
  kind,
  state: 'authenticated',
  installed: true,
  authenticated: true,
  available: true,
  mode: 'demo',
  recoveryActions: []
});

export class MockPlannerProvider implements PlannerProvider {
  readonly id = 'demo';
  readonly label = 'Demo planner';

  async check(_settings: AppSettings): Promise<ProviderStatus> {
    return demoStatus(this.id, this.label, 'planner');
  }

  async plan(input: PlannerInput, context: ProviderContext): Promise<PlannerOutput> {
    await context.emit({
      type: 'provider_event',
      stepId: 'plan',
      message: 'Demo planner created a concise execution plan.'
    });

    const needsAsset = /\b(image|asset|logo|illustration|video|screenshot)\b/i.test(input.task);

    return {
      route: needsAsset ? 'assets_then_executor' : 'executor_only',
      asset_tasks: needsAsset
        ? [
            {
              kind: /\bvideo\b/i.test(input.task) ? 'video' : 'image',
              prompt: `Create a simple reference asset for: ${input.task}`,
              output_path: '.orbitdesk/generated/demo-asset.svg'
            }
          ]
        : [],
      execution_prompt: [
        `You are working in ${input.workspacePath}.`,
        `Task: ${input.task}`,
        'Make a small, reviewable change and summarize it in the required schema.'
      ].join('\n'),
      verification: ['demo verification'],
      notes: 'Demo mode uses local mock providers and does not call external tools.'
    };
  }
}

export class MockAssetProvider implements AssetProvider {
  readonly id = 'demo';
  readonly label = 'Demo asset generator';

  async check(_settings: AppSettings): Promise<ProviderStatus> {
    return demoStatus(this.id, this.label, 'asset');
  }

  async generateAsset(task: AssetTask, context: ProviderContext): Promise<RunAsset> {
    const absolutePath = resolveInside(context.workspacePath, task.output_path);
    await mkdir(dirname(absolutePath), { recursive: true });

    const svg = [
      '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">',
      '<rect width="960" height="540" fill="#12161f"/>',
      '<path d="M120 355 C260 130, 620 120, 810 320" fill="none" stroke="#77d7c8" stroke-width="18" stroke-linecap="round"/>',
      '<circle cx="260" cy="220" r="54" fill="#f5c86a"/>',
      '<circle cx="710" cy="310" r="74" fill="#d96f5d"/>',
      `<text x="72" y="470" fill="#eef3f8" font-family="Arial, sans-serif" font-size="34">${escapeSvg(
        task.kind === 'video' ? 'Demo video placeholder' : 'Demo image asset'
      )}</text>`,
      '</svg>'
    ].join('');

    await writeFile(absolutePath, svg, 'utf8');
    await context.emit({
      type: 'asset_generated',
      stepId: 'assets',
      message: `Demo asset written to ${task.output_path}.`,
      data: { outputPath: task.output_path }
    });

    return {
      id: randomUUID(),
      kind: task.kind,
      prompt: task.prompt,
      outputPath: task.output_path,
      absolutePath,
      previewUrl: pathToFileURL(absolutePath).toString(),
      provider: this.id,
      status: 'generated'
    };
  }
}

export class MockExecutorProvider implements ExecutorProvider {
  readonly id = 'demo';
  readonly label = 'Demo executor';

  async check(_settings: AppSettings): Promise<ProviderStatus> {
    return demoStatus(this.id, this.label, 'executor');
  }

  async execute(input: ExecutorInput, context: ProviderContext): Promise<CodexResult> {
    const outputPath = 'orbit-desk-demo-output.md';
    const absolutePath = resolveInside(context.workspacePath, outputPath);
    await mkdir(dirname(absolutePath), { recursive: true });
    await writeFile(
      absolutePath,
      [
        '# Orbit Desk Demo Output',
        '',
        `Original task: ${input.originalTask}`,
        '',
        'This file was created by the mock executor so the pipeline can be demonstrated without provider setup.',
        '',
        'Execution prompt:',
        '',
        '```',
        input.prompt,
        '```',
        ''
      ].join('\n'),
      'utf8'
    );

    await context.emit({
      type: 'provider_event',
      stepId: 'execute',
      message: 'Demo executor wrote a sample output file.'
    });

    return {
      summary: 'Demo executor completed a local file change.',
      changed_files: [outputPath],
      verification_run: input.verification.length ? input.verification : ['demo verification'],
      risks: ['Demo mode does not validate real repository behavior.'],
      next_steps: ['Switch providers in Settings to run Claude, Gemini, and Codex.']
    };
  }
}

export class MockReviewerProvider implements ReviewerProvider {
  readonly id = 'demo';
  readonly label = 'Demo reviewer';

  async check(_settings: AppSettings): Promise<ProviderStatus> {
    return demoStatus(this.id, this.label, 'reviewer');
  }

  async review(input: ReviewerInput, context: ProviderContext): Promise<ReviewResult> {
    await context.emit({
      type: 'provider_event',
      stepId: 'review',
      message: 'Demo reviewer checked the mock result.'
    });

    return {
      summary: `Demo review completed for ${input.changedFiles.length} changed file(s).`,
      verdict: 'pass',
      issues: [],
      risks: ['This is a mock review, not a real code audit.'],
      next_steps: []
    };
  }
}

function escapeSvg(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}
