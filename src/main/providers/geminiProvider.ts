import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import type { AppSettings, AssetTask, ProviderStatus, RunAsset } from '../../shared/schemas';
import type { AssetProvider, ProviderContext } from './types';
import { ProviderRunError } from './types';
import { resolveInside } from '../utils/safePath';
import { createManualAssetTarget, waitForManualAsset } from './manualAssets';

export class GeminiApiAssetProvider implements AssetProvider {
  readonly id = 'gemini-api';
  readonly label = 'Gemini API assets';

  async check(_settings: AppSettings): Promise<ProviderStatus> {
    const hasKey = Boolean(getGeminiApiKey());
    return {
      id: this.id,
      label: this.label,
      kind: 'asset',
      installed: true,
      authenticated: hasKey,
      available: hasKey,
      mode: 'api',
      recoveryActions: hasKey
        ? []
        : ['Set `GEMINI_API_KEY` in the environment before launching Orbit Desk.']
    };
  }

  async generateAsset(task: AssetTask, context: ProviderContext): Promise<RunAsset> {
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      throw new ProviderRunError('Gemini API key is missing.', [
        'Set `GEMINI_API_KEY` in the environment or switch Gemini to manual mode.'
      ]);
    }

    const absolutePath = resolveInside(context.workspacePath, task.output_path);
    await mkdir(dirname(absolutePath), { recursive: true });
    await context.emit({
      type: 'provider_event',
      stepId: 'assets',
      message: `Requesting ${task.kind} asset from Gemini API.`
    });

    if (task.kind === 'image') {
      const bytes = await generateImageBytes(apiKey, context.settings.defaultImageModel, task.prompt);
      await writeFile(absolutePath, bytes);
    } else {
      const bytes = await generateVideoBytes(apiKey, context.settings.defaultVideoModel, task.prompt);
      await writeFile(absolutePath, bytes);
    }

    return {
      id: randomUUID(),
      kind: task.kind,
      prompt: task.prompt,
      outputPath: task.output_path,
      absolutePath,
      previewUrl: pathToFileURL(absolutePath).toString(),
      provider: this.id,
      status: 'generated'
    };
  }
}

export class ManualGeminiAssetProvider implements AssetProvider {
  readonly id = 'gemini-manual';
  readonly label = 'Gemini manual assets';

  async check(_settings: AppSettings): Promise<ProviderStatus> {
    return {
      id: this.id,
      label: this.label,
      kind: 'asset',
      installed: true,
      authenticated: true,
      available: true,
      mode: 'manual',
      recoveryActions: []
    };
  }

  async generateAsset(task: AssetTask, context: ProviderContext): Promise<RunAsset> {
    const target = await createManualAssetTarget(
      context.workspacePath,
      context.settings.manualAssetFolder,
      task.output_path
    );
    const absolutePath = resolveInside(context.workspacePath, task.output_path);

    await context.emit({
      type: 'manual_asset_waiting',
      stepId: 'assets',
      message: `Waiting for ${target.expectedFileName} in the manual asset folder.`,
      data: {
        prompt: task.prompt,
        expectedFileName: target.expectedFileName,
        expectedPath: target.expectedPath,
        manualFolder: target.manualFolderPath,
        outputPath: task.output_path
      }
    });

    await waitForManualAsset(target.expectedPath);
    await mkdir(dirname(absolutePath), { recursive: true });
    if (target.expectedPath !== absolutePath) {
      await copyFile(target.expectedPath, absolutePath);
    }

    return {
      id: randomUUID(),
      kind: task.kind,
      prompt: task.prompt,
      outputPath: task.output_path,
      absolutePath,
      previewUrl: pathToFileURL(absolutePath).toString(),
      provider: this.id,
      status: 'generated',
      manualFolder: target.manualFolderPath
    };
  }
}

async function generateImageBytes(
  apiKey: string,
  model: string,
  prompt: string
): Promise<Buffer> {
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  const client = ai as unknown as {
    models: {
      generateContent(input: Record<string, unknown>): Promise<unknown>;
    };
  };
  const response = await client.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseModalities: ['IMAGE']
    }
  });
  const inlineData = findInlineData(response);
  if (!inlineData) {
    throw new ProviderRunError('Gemini API did not return image bytes.', [
      'Check the image model name in Settings and the Gemini API response in provider logs.'
    ]);
  }
  return Buffer.from(inlineData.data, 'base64');
}

async function generateVideoBytes(
  apiKey: string,
  model: string,
  prompt: string
): Promise<Buffer> {
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  const client = ai as unknown as {
    models: {
      generateVideos?: (input: Record<string, unknown>) => Promise<unknown>;
    };
    operations?: {
      getVideosOperation?: (input: Record<string, unknown>) => Promise<unknown>;
    };
  };

  if (!client.models.generateVideos) {
    throw new ProviderRunError('Installed @google/genai version does not expose video generation.', [
      'Update @google/genai or switch Gemini to manual mode for video assets.'
    ]);
  }

  let operation = await client.models.generateVideos({ model, prompt });
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const videoUri = findVideoUri(operation);
    if (videoUri) {
      return fetchGeminiMedia(videoUri, apiKey);
    }
    if (isOperationDone(operation)) {
      break;
    }
    await delay(5_000);
    if (!client.operations?.getVideosOperation) {
      break;
    }
    operation = await client.operations.getVideosOperation({ operation });
  }

  throw new ProviderRunError('Gemini API did not return video bytes.', [
    'Check the video model name in Settings or use manual mode for this asset.'
  ]);
}

async function fetchGeminiMedia(uri: string, apiKey: string): Promise<Buffer> {
  const response = await fetch(uri, {
    headers: {
      'x-goog-api-key': apiKey
    }
  });
  if (!response.ok) {
    throw new Error(`Gemini media download failed with ${response.status}.`);
  }
  return Buffer.from(await response.arrayBuffer());
}

function findInlineData(value: unknown): { data: string; mimeType?: string } | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const direct = value.inlineData;
  if (isInlineData(direct)) {
    return direct;
  }
  for (const nested of Object.values(value)) {
    if (Array.isArray(nested)) {
      for (const item of nested) {
        const found = findInlineData(item);
        if (found) {
          return found;
        }
      }
    } else if (isRecord(nested)) {
      const found = findInlineData(nested);
      if (found) {
        return found;
      }
    }
  }
  return undefined;
}

function findVideoUri(value: unknown): string | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  for (const key of ['uri', 'downloadUri', 'videoUri']) {
    const candidate = value[key];
    if (typeof candidate === 'string') {
      return candidate;
    }
  }
  for (const nested of Object.values(value)) {
    if (Array.isArray(nested)) {
      for (const item of nested) {
        const found = findVideoUri(item);
        if (found) {
          return found;
        }
      }
    } else if (isRecord(nested)) {
      const found = findVideoUri(nested);
      if (found) {
        return found;
      }
    }
  }
  return undefined;
}

function isOperationDone(value: unknown): boolean {
  return isRecord(value) && value.done === true;
}

function isInlineData(value: unknown): value is { data: string; mimeType?: string } {
  return isRecord(value) && typeof value.data === 'string';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getGeminiApiKey(): string | undefined {
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
}

async function delay(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}
