import type {
  AppSettings,
  ProviderCommandDiagnostic,
  ProviderDiagnostics,
  ProviderHealthState,
  ProviderStatus
} from '../../shared/schemas';
import { runCommand, type CommandResult } from '../utils/process';
import { ExecutableResolver, type CommandRunner, type ResolveExecutableResult } from './executableResolver';
import { redactSecrets } from './redaction';

export interface ProviderHealthServiceOptions {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  shell?: string;
  runner?: CommandRunner;
}

export class ProviderHealthService {
  private readonly platform: NodeJS.Platform;
  private readonly env: NodeJS.ProcessEnv;
  private readonly runner: CommandRunner;
  private readonly resolver: ExecutableResolver;

  constructor(options: ProviderHealthServiceOptions = {}) {
    this.platform = options.platform ?? process.platform;
    this.env = { ...(options.env ?? process.env) };
    this.runner = options.runner ?? runCommandAdapter;
    this.resolver = new ExecutableResolver({
      platform: this.platform,
      env: this.env,
      shell: options.shell,
      runner: this.runner
    });
  }

  async checkCodex(
    settings: AppSettings,
    kind: ProviderStatus['kind'] = 'executor',
    label = 'Codex executor'
  ): Promise<ProviderStatus> {
    const resolved = await this.resolver.resolve(settings.codexBinaryPath);
    const command = spawnTarget(resolved, settings.codexBinaryPath);
    const version = await this.runDiagnostic(command, ['--version'], resolved.env, settings);
    const installed = version.exitCode === 0;
    const auth = installed
      ? await this.runDiagnostic(command, ['login', 'status'], resolved.env, settings)
      : undefined;
    const authenticated = auth?.exitCode === 0;
    const hint = installed
      ? authenticated
        ? undefined
        : 'Run `codex login` and confirm with `codex login status`.'
      : missingCommandHint(settings.codexBinaryPath, resolved);

    return {
      id: 'codex',
      label,
      kind,
      state: stateFromChecks(installed, authenticated),
      installed,
      authenticated,
      available: installed && authenticated,
      version: installed ? firstLine(version.stdout || version.stderr) : undefined,
      mode: 'cli',
      diagnostics: this.diagnostics(resolved, version, auth, hint, settings),
      recoveryActions: hint ? [hint] : []
    };
  }

  async checkClaude(
    settings: AppSettings,
    kind: ProviderStatus['kind'] = 'planner',
    label = 'Claude planner'
  ): Promise<ProviderStatus> {
    const resolved = await this.resolver.resolve(settings.claudeBinaryPath);
    const command = spawnTarget(resolved, settings.claudeBinaryPath);
    const version = await this.runDiagnostic(command, ['--version'], resolved.env, settings);
    const installed = version.exitCode === 0;
    const auth = installed
      ? await this.runDiagnostic(command, ['auth', 'status'], resolved.env, settings)
      : undefined;
    const authenticated = auth?.exitCode === 0;
    const warnings = claudeWarnings(this.platform, resolved.env, resolved, !installed || !authenticated);
    const misconfigured = warnings.some((warning) => /shadowing|ANTHROPIC_API_KEY/iu.test(warning));
    const hint = claudeHint(this.platform, settings.claudeBinaryPath, resolved, installed, authenticated);

    return {
      id: 'claude',
      label,
      kind,
      state: misconfigured && !authenticated ? 'misconfigured' : stateFromChecks(installed, authenticated),
      installed,
      authenticated,
      available: installed && authenticated,
      version: installed ? firstLine(version.stdout || version.stderr) : undefined,
      mode: 'cli',
      diagnostics: this.diagnostics(resolved, version, auth, hint, settings, warnings),
      recoveryActions: hint ? [hint, ...warnings] : warnings
    };
  }

  async checkGeminiApi(settings: AppSettings): Promise<ProviderStatus> {
    const environment = await this.resolver.getMergedEnvironment();
    const env = environment.env;
    const keySource = geminiKeySource(settings, env);
    const hasKey = Boolean(keySource);
    const hint = hasKey
      ? undefined
      : 'Set `GOOGLE_API_KEY`, `GEMINI_API_KEY`, or configure `settings.geminiApiKey`; manual mode works without a key.';

    return {
      id: 'gemini-api',
      label: 'Gemini API assets',
      kind: 'asset',
      state: hasKey ? 'authenticated' : 'missing',
      installed: true,
      authenticated: hasKey,
      available: hasKey,
      mode: 'api',
      diagnostics: {
        checkedAt: new Date().toISOString(),
        resolvedPathSource: 'not-required',
        pathValue: redactSecrets(env.PATH ?? env.Path ?? '', settings),
        environmentSource: environment.source,
        keySource,
        warnings: [
          ...environment.warnings,
          ...(keySource === 'GOOGLE_API_KEY' && env.GEMINI_API_KEY
          ? ['GOOGLE_API_KEY is preferred when both Gemini environment variables are present.']
          : [])
        ],
        hint
      },
      recoveryActions: hint ? [hint] : []
    };
  }

  async checkGeminiManual(): Promise<ProviderStatus> {
    return {
      id: 'gemini-manual',
      label: 'Gemini manual assets',
      kind: 'asset',
      state: 'ready_manual',
      installed: true,
      authenticated: true,
      available: true,
      mode: 'manual',
      diagnostics: {
        checkedAt: new Date().toISOString(),
        resolvedPathSource: 'not-required',
        environmentSource: 'not-required',
        warnings: [],
        hint: 'Manual mode waits for files in the workspace manual asset folder.'
      },
      recoveryActions: []
    };
  }

  async runClaudeDoctor(settings: AppSettings): Promise<ProviderCommandDiagnostic> {
    const resolved = await this.resolver.resolve(settings.claudeBinaryPath);
    const command = spawnTarget(resolved, settings.claudeBinaryPath);
    return this.runDiagnostic(command, ['doctor'], resolved.env, settings, 60_000);
  }

  async resolveCommand(
    command: string
  ): Promise<{
    command: string;
    argsPrefix: string[];
    env: NodeJS.ProcessEnv;
    resolved: ResolveExecutableResult;
  }> {
    const resolved = await this.resolver.resolve(command);
    return {
      command: resolved.spawnCommand ?? resolved.resolvedPath ?? command,
      argsPrefix: resolved.spawnArgsPrefix ?? [],
      env: resolved.env,
      resolved
    };
  }

  async getMergedEnvironment(): Promise<{ env: NodeJS.ProcessEnv; source: string; warnings: string[] }> {
    const environment = await this.resolver.getMergedEnvironment();
    return {
      env: environment.env,
      source: environment.source,
      warnings: environment.warnings
    };
  }

  private async runDiagnostic(
    target: { command: string; argsPrefix: string[] },
    args: string[],
    env: NodeJS.ProcessEnv,
    settings: AppSettings,
    timeoutMs = 15_000
  ): Promise<ProviderCommandDiagnostic> {
    const fullArgs = [...target.argsPrefix, ...args];
    const result = await this.runner(target.command, fullArgs, { env }, timeoutMs);
    return commandDiagnostic(target.command, fullArgs, result, settings);
  }

  private diagnostics(
    resolved: ResolveExecutableResult,
    version: ProviderCommandDiagnostic,
    auth: ProviderCommandDiagnostic | undefined,
    hint: string | undefined,
    settings: AppSettings,
    warnings: string[] = []
  ): ProviderDiagnostics {
    return {
      checkedAt: new Date().toISOString(),
      resolvedExecutablePath: resolved.resolvedPath,
      resolvedPathSource: resolved.resolvedPathSource,
      pathValue: redactSecrets(resolved.pathValue ?? '', settings),
      environmentSource: resolved.environmentSource,
      versionCheck: version,
      authCheck: auth,
      warnings: [...resolved.warnings, ...warnings],
      hint
    };
  }
}

function spawnTarget(
  resolved: ResolveExecutableResult,
  fallbackCommand: string
): { command: string; argsPrefix: string[] } {
  return {
    command: resolved.spawnCommand ?? resolved.resolvedPath ?? fallbackCommand,
    argsPrefix: resolved.spawnArgsPrefix ?? []
  };
}

export function commandDiagnostic(
  command: string,
  args: string[],
  result: CommandResult,
  settings: AppSettings
): ProviderCommandDiagnostic {
  return {
    command,
    args,
    attemptedCommand: [command, ...args].join(' '),
    ok: result.exitCode === 0,
    exitCode: result.exitCode,
    stdout: truncate(redactSecrets(result.stdout, settings)),
    stderr: truncate(redactSecrets(result.stderr, settings))
  };
}

export function geminiKeySource(
  settings: Pick<AppSettings, 'geminiApiKey'>,
  env: NodeJS.ProcessEnv
): string | undefined {
  if (env.GOOGLE_API_KEY) {
    return 'GOOGLE_API_KEY';
  }
  if (env.GEMINI_API_KEY) {
    return 'GEMINI_API_KEY';
  }
  if (settings.geminiApiKey) {
    return 'settings.geminiApiKey';
  }
  return undefined;
}

export function claudeWarnings(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  resolved: Pick<ResolveExecutableResult, 'resolvedPath'>,
  commandFailed: boolean
): string[] {
  const warnings: string[] = [];
  if (env.ANTHROPIC_API_KEY) {
    warnings.push('ANTHROPIC_API_KEY is set and can override Claude subscription auth.');
  }
  if (platform === 'win32' && commandFailed) {
    warnings.push(
      'On Windows, Claude Code may need Git for Windows / Git Bash. Set CLAUDE_CODE_GIT_BASH_PATH if auto-detection fails.'
    );
  }
  if (platform === 'win32' && /WindowsApps[\\/].*claude/iu.test(resolved.resolvedPath ?? '')) {
    warnings.push('WindowsApps Claude Desktop may be shadowing the Claude Code CLI.');
  }
  return warnings;
}

function stateFromChecks(installed: boolean, authenticated: boolean): ProviderHealthState {
  if (!installed) {
    return 'missing';
  }
  return authenticated ? 'authenticated' : 'installed';
}

function claudeHint(
  platform: NodeJS.Platform,
  command: string,
  resolved: ResolveExecutableResult,
  installed: boolean,
  authenticated: boolean
): string | undefined {
  if (!installed) {
    const base = missingCommandHint(command, resolved);
    return platform === 'win32'
      ? `${base} On Windows, confirm Git for Windows / Git Bash is installed and set CLAUDE_CODE_GIT_BASH_PATH if needed.`
      : base;
  }
  if (!authenticated) {
    return platform === 'win32'
      ? 'Run `claude auth status` in the same environment. If it fails only in Orbit Desk, check Git Bash and CLAUDE_CODE_GIT_BASH_PATH.'
      : 'Run `claude auth status`; if your terminal succeeds but Orbit Desk fails, refresh after reloading the app environment.';
  }
  return undefined;
}

function missingCommandHint(command: string, resolved: ResolveExecutableResult): string {
  return [
    `Orbit Desk attempted \`${command}\` using ${resolved.resolvedPathSource}.`,
    `PATH source: ${resolved.environmentSource}.`,
    'If the command works in your terminal, refresh provider checks or reload Orbit Desk so it can pick up the same shell environment.'
  ].join(' ');
}

function firstLine(value: string): string | undefined {
  return value.trim().split(/\r?\n/u)[0] || undefined;
}

function truncate(value: string): string {
  return value.length > 2_000 ? `${value.slice(0, 2_000)}\n[truncated]` : value;
}

async function runCommandAdapter(
  command: string,
  args: string[],
  options?: { env?: NodeJS.ProcessEnv },
  timeoutMs?: number
): Promise<CommandResult> {
  return runCommand(command, args, { env: options?.env }, timeoutMs);
}
