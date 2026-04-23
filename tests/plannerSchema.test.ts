import { describe, expect, it } from 'vitest';
import { plannerOutputSchema } from '../src/shared/schemas';

describe('planner schema validation', () => {
  it('accepts the structured planner contract', () => {
    const parsed = plannerOutputSchema.parse({
      route: 'assets_then_executor',
      asset_tasks: [
        {
          kind: 'image',
          prompt: 'Create a header image',
          output_path: 'assets/header.png'
        }
      ],
      execution_prompt: 'Implement the page using the generated image.',
      verification: ['npm test'],
      notes: 'Keep changes small.'
    });

    expect(parsed.route).toBe('assets_then_executor');
    expect(parsed.asset_tasks).toHaveLength(1);
  });

  it('rejects unsupported routes', () => {
    expect(() =>
      plannerOutputSchema.parse({
        route: 'everything_all_at_once',
        asset_tasks: [],
        execution_prompt: '',
        verification: [],
        notes: ''
      })
    ).toThrow();
  });
});
