import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import {
  createManualAssetTarget,
  waitForManualAsset
} from '../src/main/providers/manualAssets';

describe('manual asset watcher', () => {
  it('resolves when the expected file appears', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'orbit-manual-'));
    const target = await createManualAssetTarget(
      workspace,
      '.orbitdesk/manual-assets',
      'assets/hero.png'
    );
    const waiting = waitForManualAsset(target.expectedPath, { timeoutMs: 2_000 });

    await writeFile(target.expectedPath, 'image-bytes', 'utf8');

    await expect(waiting).resolves.toBe(target.expectedPath);
  });
});
