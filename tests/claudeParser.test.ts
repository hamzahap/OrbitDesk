import { describe, expect, it } from 'vitest';
import { parseClaudePlan } from '../src/main/providers/claudeParser';

describe('Claude JSON parsing', () => {
  it('extracts JSON from surrounding text', () => {
    const plan = parseClaudePlan(`
      Here is the plan:
      {
        "route": "executor_only",
        "asset_tasks": [],
        "execution_prompt": "Change README",
        "verification": ["npm test"],
        "notes": "No assets needed"
      }
    `);

    expect(plan.route).toBe('executor_only');
    expect(plan.execution_prompt).toBe('Change README');
  });
});
