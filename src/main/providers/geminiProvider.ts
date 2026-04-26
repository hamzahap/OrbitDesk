import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import {
  codexResultSchema,
  plannerOutputSchema,
  reviewResultSchema,
  type AppSettings,
  type AssetTask,
  type CodexResult,
  type PlannerOutput,
  type ProviderStatus,
  type ReviewResult,
  type RunAsset
} from '../../shared/schemas';
import type {
  AssetProvider,
  ExecutorInput,
  ExecutorProvider,
  PlannerInput,
  PlannerProvider,
  ProviderContext,
  ReviewerInput,
  ReviewerProvider
} from './types';
import { ProviderRunError } from './types';
import { resolveInside } from '../utils/safePath';
import { createManualAssetTarget, waitForManualAsset } from './manualAssets';
import { ProviderHealthService } from '../services/providerHealth';
import { parseJsonFromText } from './jsonExtraction';

export class GeminiPlannerProvider implements PlannerProvider {
  readonly id = 'gemini-api';
  readonly label = 'Gemini planner';

  async check(settings: AppSettings): Promise<ProviderStatus> {
    return asKind(await new ProviderHealthService().checkGeminiApi(settings), 'planner', this.label);
  }

  async plan(input: PlannerInput, context: ProviderContext): Promise<PlannerOutput> {
    const prompt = [
      'Plan this Orbit Desk local workspace task.',
      'Return only JSON with route, asset_tasks, execution_prompt, verification, and notes.',
      '',
      `Workspace: ${input.workspacePath}`,
      `Reference images: ${input.imagePaths.join('\n') || 'none'}`,
      '',
      `Task:\n${input.task}`
    ].join('\n');
    const response = await generateText(context.settings, prompt);
    return plannerOutputSchema.parse(parseJsonFromText(response));
  }
}

export class GeminiExecutorProvider implements ExecutorProvider {
  readonly id = 'gemini-api';
  readonly label = 'Gemini executor';

  async check(settings: AppSettings): Promise<ProviderStatus> {
    return asKind(await new ProviderHealthService().checkGeminiApi(settings), 'executor', this.label);
  }

  async execute(input: ExecutorInput, context: ProviderContext): Promise<CodexResult> {
    const prompt = [
      'Act as an Orbit Desk executor for this task.',
      'You cannot directly edit files in this adapter. Return a structured execution result with any recommended file changes in summary/next_steps.',
      'Return only JSON with summary, changed_files, verification_run, risks, and next_steps.',
      '',
      `Original task:\n${input.originalTask}`,
      '',
      `Execution prompt:\n${input.prompt}`,
      '',
      `Verification requested:\n${input.verification.join('\n') || 'none'}`
    ].join('\n');
    const response = await generateText(context.settings, prompt);
    return codexResultSchema.parse(parseJsonFromText(response));
  }
}

export class GeminiReviewerProvider implements ReviewerProvider {
  readonly id = 'gemini-api';
  readonly label = 'Gemini reviewer';

  async check(settings: AppSettings): Promise<ProviderStatus> {
    return asKind(await new ProviderHealthService().checkGeminiApi(settings), 'reviewer', this.label);
  }

  async review(input: ReviewerInput, context: ProviderContext): Promise<ReviewResult> {
    const prompt = [
      'Review this Orbit Desk run result.',
      'Return only JSON with summary, verdict, issues, risks, and next_steps.',
      '',
      `Task:\n${input.task}`,
      '',
      `Plan:\n${JSON.stringify(input.plan ?? null, null, 2)}`,
      '',
      `Result:\n${JSON.stringify(input.result ?? null, null, 2)}`,
      '',
      `Changed files:\n${input.changedFiles.join('\n') || 'none'}`
    ].join('\n');
    const response = await generateText(context.settings, prompt);
    return reviewResultSchema.parse(parseJsonFromText(response));
  }
}

export class GeminiApiAssetProvider implements AssetProvider {
  readonly id = 'gemini-api';
  readonly label = 'Gemini API assets';

  async check(settings: AppSettings): Promise<ProviderStatus> {
    return new ProviderHealthService().checkGeminiApi(settings);
  }

  async generateAsset(task: AssetTask, context: ProviderContext): Promise<RunAsset> {
    const apiKey = await getGeminiApiKey(context.settings);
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
    return new ProviderHealthService().checkGeminiManual();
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

async function generateText(settings: AppSettings, prompt: string): Promise<string> {
  const apiKey = await getGeminiApiKey(settings);
  if (!apiKey) {
    throw new ProviderRunError('Gemini API key is missing.', [
      'Set GOOGLE_API_KEY, GEMINI_API_KEY, or switch this pipeline role to another provider.'
    ]);
  }

  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  const client = ai as unknown as {
    models: {
      generateContent(input: Record<string, unknown>): Promise<unknown>;
    };
  };
  const response = await client.models.generateContent({
    model: settings.defaultTextModel,
    contents: prompt,
    config: {
      responseMimeType: 'application/json'
    }
  });
  const text = findText(response);
  if (!text) {
    throw new ProviderRunError('Gemini API did not return text output.', [
      'Check the Gemini text model name in Settings or choose a different provider for this role.'
    ]);
  }
  return text;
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

function findText(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value;
  }
  if (!isRecord(value)) {
    return undefined;
  }
  for (const key of ['text', 'outputText']) {
    const candidate = value[key];
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate;
    }
  }
  for (const nested of Object.values(value)) {
    if (Array.isArray(nested)) {
      for (const item of nested) {
        const found = findText(item);
        if (found) {
          return found;
        }
      }
    } else if (isRecord(nested)) {
      const found = findText(nested);
      if (found) {
        return found;
      }
    }
  }
  return undefined;
}

function asKind(
  status: ProviderStatus,
  kind: ProviderStatus['kind'],
  label: string
): ProviderStatus {
  return {
    ...status,
    kind,
    label
  };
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

async function getGeminiApiKey(settings: AppSettings): Promise<string | undefined> {
  const environment = await new ProviderHealthService().getMergedEnvironment();
  return environment.env.GOOGLE_API_KEY || environment.env.GEMINI_API_KEY || settings.geminiApiKey;
}

async function delay(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}
