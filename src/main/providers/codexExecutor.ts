import type {
  AppSettings,
  CodexResult,
  ProviderStatus,
  ReviewResult
} from '../../shared/schemas';
import type {
  ExecutorInput,
  ExecutorProvider,
  ProviderContext,
  ReviewerInput,
  ReviewerProvider
} from './types';
import { ProviderRunError } from './types';
import { runCommand, runStreamingCommand } from '../utils/process';
import {
  parseCodexNdjsonLine,
  normalizeCodexResult,
  normalizeCodexReview,
  type ParsedCodexEvent
} from './codexParser';
import { codexResultJsonSchema, reviewJsonSchema, writeTempJsonSchema } from './jsonSchemas';

export class CodexExecutorProvider implements ExecutorProvider {
  readonly id = 'codex';
  readonly label = 'Codex executor';

  async check(settings: AppSettings): Promise<ProviderStatus> {
    return checkCodex(settings, 'executor', this.id, this.label);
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

    const args = [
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
      context.settings.codexBinaryPath,
      args,
      { cwd: context.workspacePath },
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
    return checkCodex(settings, 'reviewer', this.id, this.label);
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

    const result = await runStreamingCommand(
      context.settings.codexBinaryPath,
      [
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
      { cwd: context.workspacePath },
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

async function checkCodex(
  settings: AppSettings,
  kind: ProviderStatus['kind'],
  id: string,
  label: string
): Promise<ProviderStatus> {
  const version = await runCommand(settings.codexBinaryPath, ['--version']);
  if (!version.ok) {
    return {
      id,
      label,
      kind,
      installed: false,
      authenticated: false,
      available: false,
      recoveryActions: ['Install the official Codex CLI and make sure `codex` is on PATH.']
    };
  }

  const auth = await runCommand(settings.codexBinaryPath, ['login', 'status']);
  return {
    id,
    label,
    kind,
    installed: true,
    authenticated: auth.ok,
    available: auth.ok,
    version: firstLine(version.stdout || version.stderr),
    recoveryActions: auth.ok
      ? []
      : ['Run `codex login` and confirm with `codex login status`.']
  };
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

function firstLine(value: string): string | undefined {
  return value.trim().split(/\r?\n/)[0] || undefined;
}
