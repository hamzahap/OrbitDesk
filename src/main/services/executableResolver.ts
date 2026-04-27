import { access, readFile } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join } from 'node:path';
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
  spawnCommand?: string;
  spawnArgsPrefix?: string[];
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
      const spawnTarget = await this.getWindowsSpawnTarget(command);
      return {
        command,
        resolvedPath: command,
        spawnCommand: spawnTarget.command,
        spawnArgsPrefix: spawnTarget.argsPrefix,
        resolvedPathSource: 'settings',
        pathValue,
        environmentSource: environment.source,
        env: environment.env,
        warnings: environment.warnings
      };
    }

    if (this.platform === 'win32') {
      const lookup = await this.runner('where.exe', [command], { env: environment.env }, 10_000);
      const resolvedPath = selectWindowsExecutable(lookup.stdout);
      const spawnTarget = await this.getWindowsSpawnTarget(resolvedPath);
      return {
        command,
        resolvedPath,
        spawnCommand: spawnTarget.command,
        spawnArgsPrefix: spawnTarget.argsPrefix,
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
      spawnCommand: resolvedPath,
      spawnArgsPrefix: [],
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

  private async getWindowsSpawnTarget(
    resolvedPath: string | undefined
  ): Promise<{ command?: string; argsPrefix: string[] }> {
    if (this.platform !== 'win32' || !resolvedPath) {
      return { command: resolvedPath, argsPrefix: [] };
    }

    const extension = extname(resolvedPath).toLowerCase();
    if (extension === '.cmd' || extension === '.bat') {
      const nodeScriptPath = await npmShimNodeScriptPath(resolvedPath);
      if (nodeScriptPath) {
        return {
          command: await existingPath(join(dirname(resolvedPath), 'node.exe')) ?? 'node',
          argsPrefix: [nodeScriptPath]
        };
      }
    }

    return { command: resolvedPath, argsPrefix: [] };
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

export function selectWindowsExecutable(whereOutput: string): string | undefined {
  const candidates = whereOutput
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    candidates.find((candidate) => /\.cmd$/iu.test(candidate) && !isWindowsAppsPath(candidate)) ??
    candidates.find((candidate) => /\.exe$/iu.test(candidate) && !isWindowsAppsPath(candidate)) ??
    candidates.find((candidate) => /\.(cmd|exe|bat|com)$/iu.test(candidate)) ??
    firstLine(whereOutput)
  );
}

async function npmShimNodeScriptPath(cmdPath: string): Promise<string | undefined> {
  try {
    const raw = await readFile(cmdPath, 'utf8');
    const match = raw.match(/"%dp0%\\([^"]+?\.js)"/iu);
    if (!match) {
      return undefined;
    }
    const scriptPath = join(dirname(cmdPath), match[1]);
    return (await existingPath(scriptPath)) ?? undefined;
  } catch {
    return undefined;
  }
}

async function existingPath(path: string): Promise<string | undefined> {
  try {
    await access(path);
    return path;
  } catch {
    return undefined;
  }
}

function isWindowsAppsPath(path: string): boolean {
  return /[\\/]WindowsApps[\\/]/iu.test(path);
}

async function runCommandAdapter(
  command: string,
  args: string[],
  options?: { env?: NodeJS.ProcessEnv },
  timeoutMs?: number
): Promise<CommandResult> {
  return runCommand(command, args, { env: options?.env }, timeoutMs);
}
