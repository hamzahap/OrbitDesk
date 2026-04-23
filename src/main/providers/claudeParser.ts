import { plannerOutputSchema, reviewResultSchema } from '../../shared/schemas';
import type { PlannerOutput, ReviewResult } from '../../shared/schemas';
import { parseJsonFromText } from './jsonExtraction';

export function parseClaudePlan(text: string): PlannerOutput {
  return plannerOutputSchema.parse(parseJsonFromText(text));
}

export function parseClaudeReview(text: string): ReviewResult {
  return reviewResultSchema.parse(parseJsonFromText(text));
}
