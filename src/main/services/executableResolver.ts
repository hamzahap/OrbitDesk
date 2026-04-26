import { isAbsolute } from 'node:path';
import { runCommand, type CommandResult } from '../utils/process';

export type CommandRunner = (
  command: string,
  args: string[],
  options?: { env?: NodeJS.ProcessEnv },
  timeoutMs?: number
) => Promise<CommandResult>;

export interface ResolveExecutableResult {
  command: string;
  resolvedPath?: string;
  resolvedPathSource: string;
  pathValue?: string;
  environmentSource: string;
  env: NodeJS.ProcessEnv;
  lookup?: CommandResult;
  warnings: string[];
}

export interface ExecutableResolverOptions {
  platform?: NodeJS.Platform;
  shell?: string;
  env?: NodeJS.ProcessEnv;
  runner?: CommandRunner;
}

export class ExecutableResolver {
  private readonly platform: NodeJS.Platform;
  private readonly shell?: string;
  private readonly baseEnv: NodeJS.ProcessEnv;
  private readonly runner: CommandRunner;

  constructor(options: ExecutableResolverOptions = {}) {
    this.platform = options.platform ?? process.platform;
    this.shell = options.shell ?? process.env.SHELL;
    this.baseEnv = { ...(options.env ?? process.env) };
    this.runner = options.runner ?? runCommandAdapter;
  }

  async resolve(command: string): Promise<ResolveExecutableResult> {
    const environment = await this.getMergedEnvironment();
    const pathValue = environment.env.PATH ?? environment.env.Path;

    if (hasPathSeparator(command) || isAbsolute(command)) {
      return {
        command,
        resolvedPath: command,
        resolvedPathSource: 'settings',
        pathValue,
        environmentSource: environment.source,
        env: environment.env,
        warnings: environment.warnings
      };
    }

    if (this.platform === 'win32') {
      const lookup = await this.runner('where.exe', [command], { env: environment.env }, 10_000);
      const resolvedPath = firstLine(lookup.stdout);
      return {
        command,
        resolvedPath,
        resolvedPathSource: resolvedPath ? 'where.exe' : 'not-found',
        pathValue,
        environmentSource: environment.source,
        env: environment.env,
        lookup,
        warnings: environment.warnings
      };
    }

    const shell = environment.env.SHELL || this.shell || '/bin/sh';
    const lookup = await this.runner(
      shell,
      ['-l', '-c', `command -v ${shellQuote(command)}`],
      { env: environment.env },
      10_000
    );
    const resolvedPath = firstLine(lookup.stdout);
    return {
      command,
      resolvedPath,
      resolvedPathSource: resolvedPath ? 'command -v' : 'not-found',
      pathValue,
      environmentSource: environment.source,
      env: environment.env,
      lookup,
      warnings: environment.warnings
    };
  }

  async getMergedEnvironment(): Promise<{
    env: NodeJS.ProcessEnv;
    source: string;
    warnings: string[];
  }> {
    return this.loadMergedEnvironment();
  }

  private async loadMergedEnvironment(): Promise<{
    env: NodeJS.ProcessEnv;
    source: string;
    warnings: string[];
  }> {
    if (this.platform === 'win32') {
      return {
        env: { ...this.baseEnv },
        source: 'process-env',
        warnings: []
      };
    }

    const shell = this.baseEnv.SHELL || this.shell || '/bin/sh';
    const shellEnv = await this.runner(shell, ['-l', '-c', 'env -0'], { env: this.baseEnv }, 10_000);
    if (!shellEnv.ok) {
      return {
        env: { ...this.baseEnv },
        source: 'process-env',
        warnings: [
          `Could not load login-shell environment with ${shell}; using app process environment.`
        ]
      };
    }

    const parsed = parseNullEnv(shellEnv.stdout);
    const merged = { ...this.baseEnv, ...parsed };
    Object.assign(process.env, parsed);
    return {
      env: merged,
      source: 'login-shell',
      warnings: []
    };
  }
}

export function parseNullEnv(raw: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const pair of raw.split('\u0000')) {
    if (!pair) {
      continue;
    }
    const index = pair.indexOf('=');
    if (index <= 0) {
      continue;
    }
    env[pair.slice(0, index)] = pair.slice(index + 1);
  }
  return env;
}

function hasPathSeparator(command: string): boolean {
  return /[\\/]/u.test(command);
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function firstLine(value: string): string | undefined {
  return value.trim().split(/\r?\n/u)[0] || undefined;
}

async function runCommandAdapter(
  command: string,
  args: string[],
  options?: { env?: NodeJS.ProcessEnv },
  timeoutMs?: number
): Promise<CommandResult> {
  return runCommand(command, args, { env: options?.env }, timeoutMs);
}
