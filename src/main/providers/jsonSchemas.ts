import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';

export const plannerJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['route', 'asset_tasks', 'execution_prompt', 'verification', 'notes'],
  properties: {
    route: {
      type: 'string',
      enum: ['executor_only', 'assets_then_executor', 'assets_only', 'analysis_only']
    },
    asset_tasks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'prompt', 'output_path'],
        properties: {
          kind: { type: 'string', enum: ['image', 'video'] },
          prompt: { type: 'string' },
          output_path: { type: 'string' }
        }
      }
    },
    execution_prompt: { type: 'string' },
    verification: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string' }
  }
};

export const codexResultJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'changed_files', 'verification_run', 'risks', 'next_steps'],
  properties: {
    summary: { type: 'string' },
    changed_files: { type: 'array', items: { type: 'string' } },
    verification_run: { type: 'array', items: { type: 'string' } },
    risks: { type: 'array', items: { type: 'string' } },
    next_steps: { type: 'array', items: { type: 'string' } }
  }
};

export const reviewJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'verdict', 'issues', 'risks', 'next_steps'],
  properties: {
    summary: { type: 'string' },
    verdict: { type: 'string', enum: ['pass', 'issues_found', 'not_run'] },
    issues: { type: 'array', items: { type: 'string' } },
    risks: { type: 'array', items: { type: 'string' } },
    next_steps: { type: 'array', items: { type: 'string' } }
  }
};

export async function writeTempJsonSchema(name: string, schema: object): Promise<string> {
  const filePath = join(tmpdir(), `orbit-desk-${name}-${randomUUID()}.schema.json`);
  await writeFile(filePath, JSON.stringify(schema, null, 2), 'utf8');
  return filePath;
}
