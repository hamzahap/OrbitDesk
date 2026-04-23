import { access, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { watch } from 'node:fs';
import { resolveInside, safeOutputFileName } from '../utils/safePath';

export interface ManualAssetTarget {
  manualFolderPath: string;
  expectedPath: string;
  expectedFileName: string;
}

export interface WaitForManualAssetOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function createManualAssetTarget(
  workspacePath: string,
  manualAssetFolder: string,
  outputPath: string
): Promise<ManualAssetTarget> {
  const manualFolderPath = resolveInside(workspacePath, manualAssetFolder);
  await mkdir(manualFolderPath, { recursive: true });
  const expectedFileName = safeOutputFileName(outputPath);
  return {
    manualFolderPath,
    expectedFileName,
    expectedPath: join(manualFolderPath, expectedFileName)
  };
}

export async function waitForManualAsset(
  expectedPath: string,
  options: WaitForManualAssetOptions = {}
): Promise<string> {
  if (await fileExists(expectedPath)) {
    return expectedPath;
  }

  await mkdir(dirname(expectedPath), { recursive: true });

  return new Promise((resolvePromise, reject) => {
    let settled = false;
    const cleanupFns: Array<() => void> = [];

    const settle = (callback: () => void): void => {
      if (settled) {
        return;
      }
      settled = true;
      for (const cleanup of cleanupFns) {
        cleanup();
      }
      callback();
    };

    const check = (): void => {
      void fileExists(expectedPath).then((exists) => {
        if (exists) {
          settle(() => resolvePromise(expectedPath));
        }
      });
    };

    const watcher = watch(dirname(expectedPath), { persistent: false }, check);
    cleanupFns.push(() => watcher.close());

    const poll = setInterval(check, 750);
    cleanupFns.push(() => clearInterval(poll));

    if (options.timeoutMs && options.timeoutMs > 0) {
      const timeout = setTimeout(() => {
        settle(() => reject(new Error(`Timed out waiting for ${expectedPath}.`)));
      }, options.timeoutMs);
      cleanupFns.push(() => clearTimeout(timeout));
    }

    if (options.signal) {
      if (options.signal.aborted) {
        settle(() => reject(new Error('Manual asset wait was cancelled.')));
      } else {
        const onAbort = (): void =>
          settle(() => reject(new Error('Manual asset wait was cancelled.')));
        options.signal.addEventListener('abort', onAbort, { once: true });
        cleanupFns.push(() => options.signal?.removeEventListener('abort', onAbort));
      }
    }

    check();
  });
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}
