import type {
  AppSettings,
  CodexResult,
  PlannerOutput,
  ProviderStatus,
  ReviewResult
} from '../../shared/schemas';
import type {
  ExecutorInput,
  ExecutorProvider,
  PlannerInput,
  PlannerProvider,
  ProviderContext,
  ReviewerInput,
  ReviewerProvider
} from './types';
import { ProviderRunError } from './types';
import { runStreamingCommand } from '../utils/process';
import {
  parseCodexNdjsonLine,
  normalizeCodexPlan,
  normalizeCodexResult,
  normalizeCodexReview,
  type ParsedCodexEvent
} from './codexParser';
import {
  codexResultJsonSchema,
  plannerJsonSchema,
  reviewJsonSchema,
  writeTempJsonSchema
} from './jsonSchemas';
import { ProviderHealthService } from '../services/providerHealth';

export class CodexPlannerProvider implements PlannerProvider {
  readonly id = 'codex';
  readonly label = 'Codex planner';

  async check(settings: AppSettings): Promise<ProviderStatus> {
    return new ProviderHealthService().checkCodex(settings, 'planner', this.label);
  }

  async plan(input: PlannerInput, context: ProviderContext): Promise<PlannerOutput> {
    const schemaPath = await writeTempJsonSchema('codex-plan', plannerJsonSchema);
    const events: ParsedCodexEvent[] = [];
    const prompt = [
      'Plan this local repository task for Orbit Desk.',
      'Do not edit files.',
      'Return final output as JSON matching the schema exactly.',
      '',
      `Workspace: ${input.workspacePath}`,
      `Reference images: ${input.imagePaths.length ? input.imagePaths.join(', ') : 'none'}`,
      '',
      `Task:\n${input.task}`
    ].join('\n');
    const health = new ProviderHealthService();
    const resolved = await health.resolveCommand(context.settings.codexBinaryPath);

    const result = await runStreamingCommand(
      resolved.command,
      [
        ...resolved.argsPrefix,
        'exec',
        '--json',
        '--output-schema',
        schemaPath,
        '--ask-for-approval',
        'never',
        '--sandbox',
        'read-only',
        prompt
      ],
      { cwd: input.workspacePath, env: resolved.env },
      {
        onStdoutLine: (line) => {
          const parsed = parseCodexNdjsonLine(line);
          if (!parsed) {
            return;
          }
          events.push(parsed);
          void context.emit({
            type: parsed.kind === 'error' ? 'error' : 'provider_event',
            stepId: 'plan',
            message: parsed.message,
            data: parsed.payload
          });
        },
        onStderrLine: (line) => {
          void context.emit({ type: 'log', stepId: 'plan', message: line });
        }
      }
    );

    if (!result.ok) {
      throw new ProviderRunError('Codex planning failed.', classifyCodexRecovery(result));
    }

    return normalizeCodexPlan(events, result.stdout);
  }
}

export class CodexExecutorProvider implements ExecutorProvider {
  readonly id = 'codex';
  readonly label = 'Codex executor';

  async check(settings: AppSettings): Promise<ProviderStatus> {
    return new ProviderHealthService().checkCodex(settings, 'executor', this.label);
  }

  async execute(input: ExecutorInput, context: ProviderContext): Promise<CodexResult> {
    const schemaPath = await writeTempJsonSchema('codex-result', codexResultJsonSchema);
    const prompt = [
      input.prompt,
      '',
      'Verification requested by planner:',
      input.verification.length ? input.verification.map((item) => `- ${item}`).join('\n') : '- none',
      '',
      'Return final output as JSON matching the schema exactly.'
    ].join('\n');
    const events: ParsedCodexEvent[] = [];
    const health = new ProviderHealthService();
    const resolved = await health.resolveCommand(context.settings.codexBinaryPath);

    const args = [
      ...resolved.argsPrefix,
      'exec',
      '--json',
      '--output-schema',
      schemaPath,
      '--ask-for-approval',
      'never',
      '--sandbox',
      'workspace-write',
      ...input.imagePaths.flatMap((imagePath) => ['-i', imagePath]),
      prompt
    ];

    const result = await runStreamingCommand(
      resolved.command,
      args,
      { cwd: context.workspacePath, env: resolved.env },
      {
        onStdoutLine: (line) => {
          const parsed = parseCodexNdjsonLine(line);
          if (!parsed) {
            return;
          }
          events.push(parsed);
          void context.emit({
            type: parsed.kind === 'error' ? 'error' : 'provider_event',
            stepId: 'execute',
            message: parsed.message,
            data: parsed.payload
          });
        },
        onStderrLine: (line) => {
          void context.emit({
            type: 'log',
            stepId: 'execute',
            message: line
          });
        }
      }
    );

    if (!result.ok) {
      throw new ProviderRunError('Codex execution failed.', classifyCodexRecovery(result));
    }

    return normalizeCodexResult(events, result.stdout);
  }
}

export class CodexReviewerProvider implements ReviewerProvider {
  readonly id = 'codex';
  readonly label = 'Codex reviewer';

  async check(settings: AppSettings): Promise<ProviderStatus> {
    return new ProviderHealthService().checkCodex(settings, 'reviewer', this.label);
  }

  async review(input: ReviewerInput, context: ProviderContext): Promise<ReviewResult> {
    const schemaPath = await writeTempJsonSchema('codex-review', reviewJsonSchema);
    const events: ParsedCodexEvent[] = [];
    const prompt = [
      'Review this completed local repo task. Do not edit files.',
      'Return final output as JSON matching the schema exactly.',
      '',
      `Task:\n${input.task}`,
      '',
      `Plan:\n${JSON.stringify(input.plan ?? null, null, 2)}`,
      '',
      `Result:\n${JSON.stringify(input.result ?? null, null, 2)}`,
      '',
      `Changed files:\n${input.changedFiles.join('\n') || 'none'}`
    ].join('\n');
    const health = new ProviderHealthService();
    const resolved = await health.resolveCommand(context.settings.codexBinaryPath);

    const result = await runStreamingCommand(
      resolved.command,
      [
        ...resolved.argsPrefix,
        'exec',
        '--json',
        '--output-schema',
        schemaPath,
        '--ask-for-approval',
        'never',
        '--sandbox',
        'read-only',
        prompt
      ],
      { cwd: context.workspacePath, env: resolved.env },
      {
        onStdoutLine: (line) => {
          const parsed = parseCodexNdjsonLine(line);
          if (!parsed) {
            return;
          }
          events.push(parsed);
          void context.emit({
            type: parsed.kind === 'error' ? 'error' : 'provider_event',
            stepId: 'review',
            message: parsed.message,
            data: parsed.payload
          });
        },
        onStderrLine: (line) => {
          void context.emit({ type: 'log', stepId: 'review', message: line });
        }
      }
    );

    if (!result.ok) {
      throw new ProviderRunError('Codex review failed.', classifyCodexRecovery(result));
    }

    return normalizeCodexReview(events, result.stdout);
  }
}

function classifyCodexRecovery(result: {
  stderr: string;
  stdout: string;
  errorCode?: string;
}): string[] {
  const text = `${result.stderr}\n${result.stdout}`;
  if (result.errorCode === 'ENOENT') {
    return ['Install the official Codex CLI or set the binary path in Settings.'];
  }
  if (/auth|login|credential|unauthorized/i.test(text)) {
    return ['Run `codex login` and confirm with `codex login status`.'];
  }
  if (/sandbox|permission|denied/i.test(text)) {
    return ['Check sandbox mode in Settings and confirm the workspace path is writable.'];
  }
  return ['Check Codex CLI installation, auth status, and the selected workspace permissions.'];
}
