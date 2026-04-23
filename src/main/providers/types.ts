import type {
  AppSettings,
  AssetTask,
  CodexResult,
  PlannerOutput,
  ProviderStatus,
  ReviewResult,
  RunAsset,
  RunEvent,
  StartRunInput
} from '../../shared/schemas';

export type ProviderEmit = (
  event: Omit<RunEvent, 'id' | 'runId' | 'timestamp'>
) => void | Promise<void>;

export interface ProviderContext {
  settings: AppSettings;
  workspacePath: string;
  runId: string;
  emit: ProviderEmit;
}

export interface PlannerInput {
  task: string;
  workspacePath: string;
  imagePaths: string[];
}

export interface ExecutorInput {
  prompt: string;
  verification: string[];
  imagePaths: string[];
  originalTask: string;
}

export interface ReviewerInput {
  task: string;
  plan?: PlannerOutput;
  result?: CodexResult;
  changedFiles: string[];
}

export interface PlannerProvider {
  id: string;
  label: string;
  check(settings: AppSettings): Promise<ProviderStatus>;
  plan(input: PlannerInput, context: ProviderContext): Promise<PlannerOutput>;
}

export interface AssetProvider {
  id: string;
  label: string;
  check(settings: AppSettings): Promise<ProviderStatus>;
  generateAsset(task: AssetTask, context: ProviderContext): Promise<RunAsset>;
}

export interface ExecutorProvider {
  id: string;
  label: string;
  check(settings: AppSettings): Promise<ProviderStatus>;
  execute(input: ExecutorInput, context: ProviderContext): Promise<CodexResult>;
}

export interface ReviewerProvider {
  id: string;
  label: string;
  check(settings: AppSettings): Promise<ProviderStatus>;
  review(input: ReviewerInput, context: ProviderContext): Promise<ReviewResult>;
}

export interface ProviderBundle {
  planner: PlannerProvider;
  asset: AssetProvider;
  executor: ExecutorProvider;
  reviewer: ReviewerProvider;
}

export interface ProviderRegistry {
  getBundle(settings: AppSettings): ProviderBundle;
  checkAll(settings: AppSettings): Promise<ProviderStatus[]>;
}

export class ProviderRunError extends Error {
  readonly recoveryActions: string[];

  constructor(message: string, recoveryActions: string[] = []) {
    super(message);
    this.name = 'ProviderRunError';
    this.recoveryActions = recoveryActions;
  }
}

export type StartRunRequest = StartRunInput;
