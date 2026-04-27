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
import { runCommand } from '../utils/process';
import { parseClaudePlan, parseClaudeReview } from './claudeParser';
import {
  codexResultJsonSchema,
  plannerJsonSchema,
  reviewJsonSchema,
  writeTempJsonSchema
} from './jsonSchemas';
import { ProviderHealthService } from '../services/providerHealth';
import { parseJsonFromText } from './jsonExtraction';
import { codexResultSchema } from '../../shared/schemas';

export class ClaudePlannerProvider implements PlannerProvider {
  readonly id = 'claude';
  readonly label = 'Claude planner';

  async check(settings: AppSettings): Promise<ProviderStatus> {
    return new ProviderHealthService().checkClaude(settings, 'planner', this.label);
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
    const health = new ProviderHealthService();
    const resolved = await health.resolveCommand(context.settings.claudeBinaryPath);

    const result = await runCommand(
      resolved.command,
      [...resolved.argsPrefix, '-p', prompt, '--json-schema', schemaPath],
      { cwd: input.workspacePath, env: resolved.env },
      120_000
    );

    if (!result.ok) {
      throw new ProviderRunError('Claude planning failed.', classifyClaudeRecovery(result.stderr));
    }

    return parseClaudePlan(result.stdout);
  }
}

export class ClaudeExecutorProvider implements ExecutorProvider {
  readonly id = 'claude';
  readonly label = 'Claude executor';

  async check(settings: AppSettings): Promise<ProviderStatus> {
    return new ProviderHealthService().checkClaude(settings, 'executor', this.label);
  }

  async execute(input: ExecutorInput, context: ProviderContext): Promise<CodexResult> {
    const schemaPath = await writeTempJsonSchema('claude-execute', codexResultJsonSchema);
    const prompt = [
      'Execute this local repository task for Orbit Desk.',
      'Make only the changes needed, then return concise JSON matching the provided schema.',
      '',
      `Original task:\n${input.originalTask}`,
      '',
      `Execution prompt:\n${input.prompt}`,
      '',
      `Verification requested:\n${input.verification.join('\n') || 'none'}`,
      '',
      `Reference images:\n${input.imagePaths.join('\n') || 'none'}`
    ].join('\n');
    const health = new ProviderHealthService();
    const resolved = await health.resolveCommand(context.settings.claudeBinaryPath);

    const result = await runCommand(
      resolved.command,
      [...resolved.argsPrefix, '-p', prompt, '--json-schema', schemaPath],
      { cwd: context.workspacePath, env: resolved.env },
      120_000
    );

    if (!result.ok) {
      throw new ProviderRunError('Claude execution failed.', classifyClaudeRecovery(result.stderr));
    }

    return codexResultSchema.parse(parseJsonFromText(result.stdout));
  }
}

export class ClaudeReviewerProvider implements ReviewerProvider {
  readonly id = 'claude';
  readonly label = 'Claude reviewer';

  async check(settings: AppSettings): Promise<ProviderStatus> {
    return new ProviderHealthService().checkClaude(settings, 'reviewer', this.label);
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
    const health = new ProviderHealthService();
    const resolved = await health.resolveCommand(context.settings.claudeBinaryPath);

    const result = await runCommand(
      resolved.command,
      [...resolved.argsPrefix, '-p', prompt, '--json-schema', schemaPath],
      { cwd: context.workspacePath, env: resolved.env },
      120_000
    );

    if (!result.ok) {
      throw new ProviderRunError('Claude review failed.', classifyClaudeRecovery(result.stderr));
    }

    return parseClaudeReview(result.stdout);
  }
}

function classifyClaudeRecovery(stderr: string): string[] {
  if (/auth|login|credential/i.test(stderr)) {
    return ['Run `claude auth status` to confirm auth, then sign in with the Claude CLI.'];
  }
  return ['Check Claude CLI installation, auth status, and that the selected workspace is readable.'];
}
