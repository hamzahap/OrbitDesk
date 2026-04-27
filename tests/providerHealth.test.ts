import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../src/shared/schemas';
import type { AppSettings } from '../src/shared/schemas';
import {
  ExecutableResolver,
  selectWindowsExecutable
} from '../src/main/services/executableResolver';
import type { CommandRunner } from '../src/main/services/executableResolver';
import {
  claudeWarnings,
  geminiKeySource,
  ProviderHealthService
} from '../src/main/services/providerHealth';

describe('provider health checks', () => {
  it('uses `codex login status` exit code as the auth source of truth', async () => {
    const calls: string[] = [];
    const runner: CommandRunner = async (command, args) => {
      calls.push([command, ...args].join(' '));
      if (command === 'where.exe') {
        return ok(String.raw`C:\tools\codex.exe`);
      }
      if (args.join(' ') === '--version') {
        return ok('codex 1.0.0');
      }
      if (args.join(' ') === 'login status') {
        return fail(7, '', 'not authenticated');
      }
      return fail(1, '', 'unexpected');
    };

    const service = new ProviderHealthService({
      platform: 'win32',
      env: { PATH: String.raw`C:\tools` },
      runner
    });

    const status = await service.checkCodex(settings());

    expect(calls).toContain(String.raw`C:\tools\codex.exe login status`);
    expect(status.installed).toBe(true);
    expect(status.authenticated).toBe(false);
    expect(status.diagnostics?.authCheck?.exitCode).toBe(7);
  });

  it('uses `claude auth status` exit code as the auth source of truth', async () => {
    const calls: string[] = [];
    const runner: CommandRunner = async (command, args) => {
      calls.push([command, ...args].join(' '));
      if (command === 'where.exe') {
        return ok(String.raw`C:\tools\claude.exe`);
      }
      if (args.join(' ') === '--version') {
        return ok('claude 2.0.0');
      }
      if (args.join(' ') === 'auth status') {
        return ok('{"subscription":"ok"}');
      }
      return fail(1, '', 'unexpected');
    };

    const service = new ProviderHealthService({
      platform: 'win32',
      env: { PATH: String.raw`C:\tools` },
      runner
    });

    const status = await service.checkClaude(settings());

    expect(calls).toContain(String.raw`C:\tools\claude.exe auth status`);
    expect(status.authenticated).toBe(true);
    expect(status.diagnostics?.authCheck?.exitCode).toBe(0);
  });

  it('accepts Gemini keys from settings, GEMINI_API_KEY, or GOOGLE_API_KEY', () => {
    expect(geminiKeySource({ geminiApiKey: 'settings-key' }, {})).toBe('settings.geminiApiKey');
    expect(geminiKeySource({}, { GEMINI_API_KEY: 'gemini-key' })).toBe('GEMINI_API_KEY');
    expect(
      geminiKeySource(
        { geminiApiKey: 'settings-key' },
        { GEMINI_API_KEY: 'gemini-key', GOOGLE_API_KEY: 'google-key' }
      )
    ).toBe('GOOGLE_API_KEY');
  });

  it('reports manual Gemini mode as ready without an API key', async () => {
    const service = new ProviderHealthService({ env: {} });
    const status = await service.checkGeminiManual();

    expect(status.available).toBe(true);
    expect(status.state).toBe('ready_manual');
    expect(status.mode).toBe('manual');
  });

  it('detects Gemini API keys from merged login-shell environment', async () => {
    const runner: CommandRunner = async (_command, args) => {
      if (args.join(' ') === '-l -c env -0') {
        return ok('GOOGLE_API_KEY=from-login-shell\u0000PATH=/login/bin\u0000');
      }
      return fail(1, '', 'unexpected');
    };
    const service = new ProviderHealthService({
      platform: 'linux',
      env: { SHELL: '/bin/bash', PATH: '/app/bin' },
      runner
    });

    const status = await service.checkGeminiApi(settings());

    expect(status.available).toBe(true);
    expect(status.diagnostics?.keySource).toBe('GOOGLE_API_KEY');
    expect(status.diagnostics?.environmentSource).toBe('login-shell');
  });

  it('returns a resolved command and merged environment for provider execution', async () => {
    const runner: CommandRunner = async (_command, args) => {
      if (args.join(' ') === '-l -c env -0') {
        return ok('PATH=/login/bin\u0000SHELL=/bin/bash\u0000');
      }
      if (args.join(' ') === "-l -c command -v 'claude'") {
        return ok('/login/bin/claude');
      }
      return fail(1, '', 'unexpected');
    };
    const service = new ProviderHealthService({
      platform: 'linux',
      env: { SHELL: '/bin/bash', PATH: '/app/bin' },
      runner
    });

    const resolved = await service.resolveCommand('claude');

    expect(resolved.command).toBe('/login/bin/claude');
    expect(resolved.env.PATH).toBe('/login/bin');
  });

  it('adds Windows Claude Git Bash and WindowsApps shadowing hints', () => {
    const warnings = claudeWarnings(
      'win32',
      { ANTHROPIC_API_KEY: 'secret' },
      {
        resolvedPath: String.raw`C:\Users\me\AppData\Local\Microsoft\WindowsApps\claude.exe`
      },
      true
    );

    expect(warnings.join('\n')).toContain('ANTHROPIC_API_KEY');
    expect(warnings.join('\n')).toContain('Git Bash');
    expect(warnings.join('\n')).toContain('WindowsApps Claude Desktop');
  });

  it('prefers spawnable Windows npm shims over extensionless launcher files', () => {
    expect(
      selectWindowsExecutable(
        [
          String.raw`C:\Users\me\AppData\Roaming\npm\codex`,
          String.raw`C:\Users\me\AppData\Roaming\npm\codex.cmd`,
          String.raw`C:\Program Files\WindowsApps\OpenAI.Codex\codex.exe`
        ].join('\r\n')
      )
    ).toBe(String.raw`C:\Users\me\AppData\Roaming\npm\codex.cmd`);
  });

  it('merges login-shell environment on macOS/Linux before resolving binaries', async () => {
    const calls: string[] = [];
    const runner: CommandRunner = async (command, args) => {
      calls.push([command, ...args].join(' '));
      if (args.join(' ') === '-l -c env -0') {
        return ok('PATH=/login/bin\u0000SHELL=/bin/zsh\u0000');
      }
      if (args.join(' ') === "-l -c command -v 'codex'") {
        return ok('/login/bin/codex');
      }
      return fail(1, '', 'unexpected');
    };

    const resolver = new ExecutableResolver({
      platform: 'darwin',
      env: { SHELL: '/bin/zsh', PATH: '/app/bin' },
      runner
    });

    const resolved = await resolver.resolve('codex');

    expect(calls[0]).toBe('/bin/zsh -l -c env -0');
    expect(resolved.environmentSource).toBe('login-shell');
    expect(resolved.env.PATH).toBe('/login/bin');
    expect(resolved.resolvedPath).toBe('/login/bin/codex');
  });
});

function settings(overrides: Partial<AppSettings> = {}): AppSettings {
  return { ...defaultSettings(), ...overrides };
}

function ok(stdout = '') {
  return {
    ok: true,
    exitCode: 0,
    stdout,
    stderr: ''
  };
}

function fail(exitCode: number, stdout = '', stderr = '') {
  return {
    ok: false,
    exitCode,
    stdout,
    stderr
  };
}
