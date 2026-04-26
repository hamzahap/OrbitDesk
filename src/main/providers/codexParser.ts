import { codexResultSchema, plannerOutputSchema, reviewResultSchema } from '../../shared/schemas';
import type { CodexResult, PlannerOutput, ReviewResult } from '../../shared/schemas';
import { parseJsonFromText } from './jsonExtraction';

export interface ParsedCodexEvent {
  kind: 'log' | 'tool' | 'error' | 'final';
  message: string;
  payload: unknown;
}

export function parseCodexNdjsonLine(line: string): ParsedCodexEvent | undefined {
  const trimmed = line.trim();
  if (!trimmed) {
    return undefined;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(trimmed);
  } catch {
    return {
      kind: 'log',
      message: trimmed,
      payload: trimmed
    };
  }

  const type = stringField(payload, 'type').toLowerCase();
  const message = extractMessage(payload);

  if (type.includes('error') || hasField(payload, 'error')) {
    return { kind: 'error', message: message || 'Codex reported an error.', payload };
  }

  if (
    type === 'result' ||
    type === 'final' ||
    type.includes('completed') ||
    hasField(payload, 'final_output')
  ) {
    return { kind: 'final', message: message || 'Codex completed.', payload };
  }

  if (
    type.includes('tool') ||
    type.includes('exec') ||
    type.includes('command') ||
    hasField(payload, 'cmd')
  ) {
    return { kind: 'tool', message: message || 'Codex ran a tool.', payload };
  }

  return { kind: 'log', message: message || trimmed, payload };
}

export function normalizeCodexResult(events: ParsedCodexEvent[], fallback: string): CodexResult {
  for (const event of [...events].reverse()) {
    const candidate = extractResultCandidate(event.payload);
    const parsed = codexResultSchema.safeParse(candidate);
    if (parsed.success) {
      return parsed.data;
    }
  }

  const parsedFromFallback = tryParseCodexResult(fallback);
  if (parsedFromFallback) {
    return parsedFromFallback;
  }

  return codexResultSchema.parse({
    summary: fallback.trim() || 'Codex completed without a structured final summary.',
    changed_files: [],
    verification_run: [],
    risks: ['Codex output did not match the expected result schema.'],
    next_steps: []
  });
}

export function normalizeCodexPlan(events: ParsedCodexEvent[], fallback: string): PlannerOutput {
  for (const event of [...events].reverse()) {
    const candidate = extractResultCandidate(event.payload);
    const parsed = plannerOutputSchema.safeParse(candidate);
    if (parsed.success) {
      return parsed.data;
    }
  }

  return plannerOutputSchema.parse(parseJsonFromText(fallback));
}

export function normalizeCodexReview(events: ParsedCodexEvent[], fallback: string): ReviewResult {
  for (const event of [...events].reverse()) {
    const candidate = extractResultCandidate(event.payload);
    const parsed = reviewResultSchema.safeParse(candidate);
    if (parsed.success) {
      return parsed.data;
    }
  }

  try {
    return reviewResultSchema.parse(parseJsonFromText(fallback));
  } catch {
    return reviewResultSchema.parse({
      summary: fallback.trim() || 'Codex review completed without structured output.',
      verdict: 'not_run',
      issues: [],
      risks: ['Codex review output did not match the expected review schema.'],
      next_steps: []
    });
  }
}

function tryParseCodexResult(text: string): CodexResult | undefined {
  try {
    return codexResultSchema.parse(parseJsonFromText(text));
  } catch {
    return undefined;
  }
}

function extractResultCandidate(payload: unknown): unknown {
  if (typeof payload === 'string') {
    try {
      return parseJsonFromText(payload);
    } catch {
      return payload;
    }
  }

  if (!isRecord(payload)) {
    return payload;
  }

  for (const key of ['result', 'final_output', 'output', 'response', 'message', 'data']) {
    const value = payload[key];
    if (typeof value === 'string') {
      try {
        return parseJsonFromText(value);
      } catch {
        continue;
      }
    }
    if (isRecord(value)) {
      return value;
    }
  }

  return payload;
}

function extractMessage(payload: unknown): string {
  if (typeof payload === 'string') {
    return payload;
  }
  if (!isRecord(payload)) {
    return '';
  }

  for (const key of ['message', 'text', 'summary', 'delta', 'output']) {
    const value = payload[key];
    if (typeof value === 'string' && value.trim()) {
      return value;
    }
  }

  const nested = payload.data;
  if (isRecord(nested)) {
    return extractMessage(nested);
  }

  return '';
}

function stringField(payload: unknown, key: string): string {
  return isRecord(payload) && typeof payload[key] === 'string' ? payload[key] : '';
}

function hasField(payload: unknown, key: string): boolean {
  return isRecord(payload) && key in payload;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
