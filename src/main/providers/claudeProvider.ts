import type {
  AppSettings,
  PlannerOutput,
  ProviderStatus,
  ReviewResult
} from '../../shared/schemas';
import type {
  PlannerInput,
  PlannerProvider,
  ProviderContext,
  ReviewerInput,
  ReviewerProvider
} from './types';
import { ProviderRunError } from './types';
import { runCommand } from '../utils/process';
import { parseClaudePlan, parseClaudeReview } from './claudeParser';
import { plannerJsonSchema, reviewJsonSchema, writeTempJsonSchema } from './jsonSchemas';

export class ClaudePlannerProvider implements PlannerProvider {
  readonly id = 'claude';
  readonly label = 'Claude planner';

  async check(settings: AppSettings): Promise<ProviderStatus> {
    return checkClaude(settings, 'planner', this.id, this.label);
  }

  async plan(input: PlannerInput, context: ProviderContext): Promise<PlannerOutput> {
    const schemaPath = await writeTempJsonSchema('claude-plan', plannerJsonSchema);
    const prompt = [
      'Plan this local repository task for Orbit Desk.',
      'Return only concise JSON matching the provided schema.',
      'Choose route based on whether media assets are required.',
      '',
      `Workspace: ${input.workspacePath}`,
      `Reference images: ${input.imagePaths.length ? input.imagePaths.join(', ') : 'none'}`,
      '',
      `Task:\n${input.task}`
    ].join('\n');

    const result = await runCommand(
      context.settings.claudeBinaryPath,
      ['-p', prompt, '--json-schema', schemaPath],
      { cwd: input.workspacePath },
      120_000
    );

    if (!result.ok) {
      throw new ProviderRunError('Claude planning failed.', classifyClaudeRecovery(result.stderr));
    }

    return parseClaudePlan(result.stdout);
  }
}

export class ClaudeReviewerProvider implements ReviewerProvider {
  readonly id = 'claude';
  readonly label = 'Claude reviewer';

  async check(settings: AppSettings): Promise<ProviderStatus> {
    return checkClaude(settings, 'reviewer', this.id, this.label);
  }

  async review(input: ReviewerInput, context: ProviderContext): Promise<ReviewResult> {
    const schemaPath = await writeTempJsonSchema('claude-review', reviewJsonSchema);
    const prompt = [
      'Review this Orbit Desk run result.',
      'Return only JSON matching the provided schema. Be concise and practical.',
      '',
      `Task:\n${input.task}`,
      '',
      `Plan:\n${JSON.stringify(input.plan ?? null, null, 2)}`,
      '',
      `Result:\n${JSON.stringify(input.result ?? null, null, 2)}`,
      '',
      `Changed files:\n${input.changedFiles.join('\n') || 'none'}`
    ].join('\n');

    const result = await runCommand(
      context.settings.claudeBinaryPath,
      ['-p', prompt, '--json-schema', schemaPath],
      { cwd: context.workspacePath },
      120_000
    );

    if (!result.ok) {
      throw new ProviderRunError('Claude review failed.', classifyClaudeRecovery(result.stderr));
    }

    return parseClaudeReview(result.stdout);
  }
}

async function checkClaude(
  settings: AppSettings,
  kind: ProviderStatus['kind'],
  id: string,
  label: string
): Promise<ProviderStatus> {
  const version = await runCommand(settings.claudeBinaryPath, ['--version']);
  if (!version.ok) {
    return {
      id,
      label,
      kind,
      installed: false,
      authenticated: false,
      available: false,
      recoveryActions: ['Install the official Claude CLI and make sure it is on PATH.']
    };
  }

  const auth = await runCommand(settings.claudeBinaryPath, ['auth', 'status']);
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
      : ['Run `claude auth login` or the Claude CLI login command for your installation.']
  };
}

function classifyClaudeRecovery(stderr: string): string[] {
  if (/auth|login|credential/i.test(stderr)) {
    return ['Run `claude auth status` to confirm auth, then sign in with the Claude CLI.'];
  }
  return ['Check Claude CLI installation, auth status, and that the selected workspace is readable.'];
}

function firstLine(value: string): string | undefined {
  return value.trim().split(/\r?\n/)[0] || undefined;
}
