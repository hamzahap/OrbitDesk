import type { GitInfo } from '../../shared/schemas';
import { runCommand } from '../utils/process';

export async function getGitInfo(workspacePath: string): Promise<GitInfo> {
  const isRepo = await runCommand('git', ['rev-parse', '--is-inside-work-tree'], {
    cwd: workspacePath
  });
  if (!isRepo.ok || !/true/i.test(isRepo.stdout)) {
    return {
      isRepo: false,
      statusShort: [],
      error: isRepo.errorCode === 'ENOENT' ? 'Git is not available on PATH.' : undefined
    };
  }

  const branch = await runCommand('git', ['branch', '--show-current'], { cwd: workspacePath });
  const status = await runCommand('git', ['status', '--short'], { cwd: workspacePath });

  return {
    isRepo: true,
    branch: branch.stdout.trim() || 'detached',
    statusShort: status.stdout
      .split(/\r?\n/)
      .map((line) => line.trimEnd())
      .filter(Boolean),
    error: status.ok ? undefined : status.stderr.trim() || undefined
  };
}
