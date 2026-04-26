import { z } from 'zod';

export const providerHealthStateSchema = z.enum([
  'installed',
  'authenticated',
  'ready_manual',
  'missing',
  'misconfigured'
]);

export type ProviderHealthState = z.infer<typeof providerHealthStateSchema>;

export const providerCommandDiagnosticSchema = z.object({
  command: z.string(),
  args: z.array(z.string()).default([]),
  attemptedCommand: z.string(),
  ok: z.boolean(),
  exitCode: z.number().nullable(),
  stdout: z.string().default(''),
  stderr: z.string().default('')
});

export type ProviderCommandDiagnostic = z.infer<typeof providerCommandDiagnosticSchema>;

export const providerDiagnosticsSchema = z.object({
  checkedAt: z.string(),
  resolvedExecutablePath: z.string().optional(),
  resolvedPathSource: z.string().default('not-found'),
  pathValue: z.string().optional(),
  environmentSource: z.string().default('process'),
  versionCheck: providerCommandDiagnosticSchema.optional(),
  authCheck: providerCommandDiagnosticSchema.optional(),
  doctorCheck: providerCommandDiagnosticSchema.optional(),
  keySource: z.string().optional(),
  warnings: z.array(z.string()).default([]),
  hint: z.string().optional()
});

export type ProviderDiagnostics = z.infer<typeof providerDiagnosticsSchema>;

export const providerStatusSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(['planner', 'asset', 'executor', 'reviewer', 'utility']),
  state: providerHealthStateSchema.default('missing'),
  installed: z.boolean(),
  authenticated: z.boolean(),
  available: z.boolean(),
  version: z.string().optional(),
  mode: z.string().optional(),
  diagnostics: providerDiagnosticsSchema.optional(),
  recoveryActions: z.array(z.string()).default([])
});

export type ProviderStatus = z.infer<typeof providerStatusSchema>;

export const agentProviderIdSchema = z.enum(['demo', 'codex', 'claude', 'gemini-api']);
export type AgentProviderId = z.infer<typeof agentProviderIdSchema>;

export const assetProviderIdSchema = z.enum(['demo', 'gemini-api', 'gemini-manual']);
export type AssetProviderId = z.infer<typeof assetProviderIdSchema>;

export const settingsSchema = z.object({
  hasCompletedSetup: z.boolean().default(false),
  demoMode: z.boolean().default(true),
  plannerProvider: agentProviderIdSchema.default('demo'),
  assetProvider: assetProviderIdSchema.default('demo'),
  executorProvider: agentProviderIdSchema.default('demo'),
  reviewerProvider: agentProviderIdSchema.default('demo'),
  codexBinaryPath: z.string().min(1).default('codex'),
  claudeBinaryPath: z.string().min(1).default('claude'),
  geminiApiKey: z.string().optional(),
  defaultTextModel: z.string().min(1).default('gemini-2.5-flash'),
  defaultImageModel: z.string().min(1).default('gemini-3.1-flash-image-preview'),
  defaultVideoModel: z.string().min(1).default('veo-3.1-generate-preview'),
  sandboxMode: z.enum(['workspace-write', 'read-only']).default('workspace-write'),
  manualAssetFolder: z.string().min(1).default('.orbitdesk/manual-assets'),
  kimiEnabled: z.literal(false).default(false)
});

export type AppSettings = z.infer<typeof settingsSchema>;

export const assetTaskSchema = z.object({
  kind: z.enum(['image', 'video']),
  prompt: z.string().min(1),
  output_path: z.string().min(1)
});

export type AssetTask = z.infer<typeof assetTaskSchema>;

export const plannerOutputSchema = z.object({
  route: z.enum(['executor_only', 'assets_then_executor', 'assets_only', 'analysis_only']),
  asset_tasks: z.array(assetTaskSchema).default([]),
  execution_prompt: z.string().default(''),
  verification: z.array(z.string()).default([]),
  notes: z.string().default('')
});

export type PlannerOutput = z.infer<typeof plannerOutputSchema>;

export const codexResultSchema = z.object({
  summary: z.string().default(''),
  changed_files: z.array(z.string()).default([]),
  verification_run: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  next_steps: z.array(z.string()).default([])
});

export type CodexResult = z.infer<typeof codexResultSchema>;

export const reviewResultSchema = z.object({
  summary: z.string().default(''),
  verdict: z.enum(['pass', 'issues_found', 'not_run']).default('not_run'),
  issues: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  next_steps: z.array(z.string()).default([])
});

export type ReviewResult = z.infer<typeof reviewResultSchema>;

export const runOptionsSchema = z.object({
  planOnly: z.boolean().default(false),
  autoAssets: z.boolean().default(true),
  autoReview: z.boolean().default(true)
});

export type RunOptions = z.infer<typeof runOptionsSchema>;

export const startRunInputSchema = z.object({
  workspacePath: z.string().min(1),
  task: z.string().min(1),
  imagePaths: z.array(z.string()).default([]),
  options: runOptionsSchema.default({ planOnly: false, autoAssets: true, autoReview: true })
});

export type StartRunInput = z.infer<typeof startRunInputSchema>;

export const runStepSchema = z.object({
  id: z.enum(['plan', 'assets', 'execute', 'review']),
  label: z.string(),
  status: z.enum(['pending', 'running', 'waiting', 'succeeded', 'failed', 'skipped']),
  startedAt: z.string().optional(),
  completedAt: z.string().optional(),
  detail: z.string().optional()
});

export type RunStep = z.infer<typeof runStepSchema>;

export const runAssetSchema = z.object({
  id: z.string(),
  kind: z.enum(['image', 'video']),
  prompt: z.string(),
  outputPath: z.string(),
  absolutePath: z.string(),
  previewUrl: z.string().optional(),
  provider: z.string(),
  status: z.enum(['waiting', 'generated', 'failed']),
  manualFolder: z.string().optional(),
  error: z.string().optional()
});

export type RunAsset = z.infer<typeof runAssetSchema>;

export const gitInfoSchema = z.object({
  isRepo: z.boolean(),
  branch: z.string().optional(),
  statusShort: z.array(z.string()).default([]),
  error: z.string().optional()
});

export type GitInfo = z.infer<typeof gitInfoSchema>;

export const runEventSchema = z.object({
  id: z.string(),
  runId: z.string(),
  timestamp: z.string(),
  type: z.enum([
    'status',
    'log',
    'provider_event',
    'manual_asset_waiting',
    'asset_generated',
    'error',
    'result'
  ]),
  stepId: z.enum(['plan', 'assets', 'execute', 'review']).optional(),
  message: z.string(),
  data: z.unknown().optional()
});

export type RunEvent = z.infer<typeof runEventSchema>;

export const runRecordSchema = z.object({
  id: z.string(),
  status: z.enum(['queued', 'running', 'waiting', 'succeeded', 'failed', 'cancelled']),
  workspacePath: z.string(),
  task: z.string(),
  imagePaths: z.array(z.string()).default([]),
  options: runOptionsSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().optional(),
  error: z.string().optional(),
  recoveryActions: z.array(z.string()).default([]),
  steps: z.array(runStepSchema),
  plan: plannerOutputSchema.optional(),
  assets: z.array(runAssetSchema).default([]),
  result: codexResultSchema.optional(),
  review: reviewResultSchema.optional(),
  gitBefore: gitInfoSchema.optional(),
  gitAfter: gitInfoSchema.optional(),
  events: z.array(runEventSchema).default([])
});

export type RunRecord = z.infer<typeof runRecordSchema>;

export const initialSteps = (): RunStep[] => [
  { id: 'plan', label: 'Plan', status: 'pending' },
  { id: 'assets', label: 'Assets', status: 'pending' },
  { id: 'execute', label: 'Execute', status: 'pending' },
  { id: 'review', label: 'Review', status: 'pending' }
];

export const defaultSettings = (): AppSettings => settingsSchema.parse({});

export const manualAssetWaitingDataSchema = z.object({
  prompt: z.string(),
  expectedFileName: z.string(),
  expectedPath: z.string(),
  manualFolder: z.string(),
  outputPath: z.string()
});

export type ManualAssetWaitingData = z.infer<typeof manualAssetWaitingDataSchema>;
