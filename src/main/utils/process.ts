import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams, SpawnOptionsWithoutStdio } from 'node:child_process';

export interface CommandResult {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  errorCode?: string;
}

export interface StreamHandlers {
  onStdoutLine?: (line: string) => void;
  onStderrLine?: (line: string) => void;
}

export async function runCommand(
  command: string,
  args: string[],
  options: SpawnOptionsWithoutStdio = {},
  timeoutMs = 15_000
): Promise<CommandResult> {
  return new Promise((resolvePromise) => {
    let child: ChildProcessWithoutNullStreams | undefined;
    const stdout: string[] = [];
    const stderr: string[] = [];
    let finished = false;

    const finish = (result: CommandResult): void => {
      if (finished) {
        return;
      }
      finished = true;
      clearTimeout(timer);
      resolvePromise(result);
    };

    const timer = setTimeout(() => {
      child?.kill();
      finish({
        ok: false,
        exitCode: null,
        stdout: stdout.join(''),
        stderr: `${stderr.join('')}\nCommand timed out after ${timeoutMs}ms.`,
        errorCode: 'ETIMEDOUT'
      });
    }, timeoutMs);

    try {
      child = spawn(command, args, { ...options, windowsHide: true });
    } catch (error) {
      clearTimeout(timer);
      resolvePromise(spawnFailure(error));
      return;
    }

    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk.toString('utf8')));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk.toString('utf8')));
    child.on('error', (error) => finish(spawnFailure(error)));
    child.on('close', (exitCode) =>
      finish({
        ok: exitCode === 0,
        exitCode,
        stdout: stdout.join(''),
        stderr: stderr.join('')
      })
    );
  });
}

export async function runStreamingCommand(
  command: string,
  args: string[],
  options: SpawnOptionsWithoutStdio,
  handlers: StreamHandlers
): Promise<CommandResult> {
  return new Promise((resolvePromise) => {
    let child: ChildProcessWithoutNullStreams;
    const stdout: string[] = [];
    const stderr: string[] = [];
    let stdoutBuffer = '';
    let stderrBuffer = '';

    try {
      child = spawn(command, args, { ...options, windowsHide: true });
    } catch (error) {
      resolvePromise(spawnFailure(error));
      return;
    }

    child.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stdout.push(text);
      stdoutBuffer = flushLines(stdoutBuffer + text, handlers.onStdoutLine);
    });

    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stderr.push(text);
      stderrBuffer = flushLines(stderrBuffer + text, handlers.onStderrLine);
    });

    child.on('error', (error) => resolvePromise(spawnFailure(error)));
    child.on('close', (exitCode) => {
      if (stdoutBuffer.trim()) {
        handlers.onStdoutLine?.(stdoutBuffer.trim());
      }
      if (stderrBuffer.trim()) {
        handlers.onStderrLine?.(stderrBuffer.trim());
      }
      resolvePromise({
        ok: exitCode === 0,
        exitCode,
        stdout: stdout.join(''),
        stderr: stderr.join('')
      });
    });
  });
}

function flushLines(buffer: string, onLine?: (line: string) => void): string {
  const parts = buffer.split(/\r?\n/);
  const remainder = parts.pop() ?? '';
  for (const line of parts) {
    if (line.trim()) {
      onLine?.(line);
    }
  }
  return remainder;
}

function spawnFailure(error: unknown): CommandResult {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : 'ESPAWN';
  const message = error instanceof Error ? error.message : 'Failed to start process.';

  return {
    ok: false,
    exitCode: null,
    stdout: '',
    stderr: message,
    errorCode: code
  };
}
