import { describe, expect, it } from 'vitest';
import { normalizeCodexResult, parseCodexNdjsonLine } from '../src/main/providers/codexParser';

describe('Codex NDJSON parsing', () => {
  it('parses provider events from JSON lines', () => {
    const parsed = parseCodexNdjsonLine(
      JSON.stringify({ type: 'command.started', message: 'npm test' })
    );

    expect(parsed?.kind).toBe('tool');
    expect(parsed?.message).toBe('npm test');
  });

  it('normalizes a structured final result', () => {
    const event = parseCodexNdjsonLine(
      JSON.stringify({
        type: 'result',
        output: JSON.stringify({
          summary: 'Done',
          changed_files: ['README.md'],
          verification_run: ['npm test'],
          risks: [],
          next_steps: []
        })
      })
    );

    const result = normalizeCodexResult(event ? [event] : [], '');

    expect(result.summary).toBe('Done');
    expect(result.changed_files).toEqual(['README.md']);
  });

  it('falls back when output is not structured', () => {
    const result = normalizeCodexResult([], 'plain text summary');

    expect(result.summary).toBe('plain text summary');
    expect(result.risks).toHaveLength(1);
  });
});
