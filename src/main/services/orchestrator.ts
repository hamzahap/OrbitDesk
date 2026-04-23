import { randomUUID } from 'node:crypto';
import {
  codexResultSchema,
  initialSteps,
  startRunInputSchema,
  type AppSettings,
  type CodexResult,
  type PlannerOutput,
  type RunEvent,
  type RunRecord,
  type RunStep,
  type StartRunInput
} from '../../shared/schemas';
import type { PersistenceService } from './persistence';
import type { ProviderBundle, ProviderContext, ProviderRegistry } from '../providers/types';
import { ProviderRunError } from '../providers/types';
import { getGitInfo } from './git';

export type RunEventSink = (event: RunEvent) => void;

export class OrchestratorService {
  private readonly activeRuns = new Map<string, Promise<RunRecord>>();

  constructor(
    private readonly persistence: PersistenceService,
    private readonly registry: ProviderRegistry,
    private readonly eventSink?: RunEventSink
  ) {}

  async startRun(input: StartRunInput): Promise<RunRecord> {
    const parsed = startRunInputSchema.parse(input);
    const now = new Date().toISOString();
    const run: RunRecord = {
      id: randomUUID(),
      status: 'queued',
      workspacePath: parsed.workspacePath,
      task: parsed.task,
      imagePaths: parsed.imagePaths,
      options: parsed.options,
      createdAt: now,
      updatedAt: now,
      steps: initialSteps(),
      assets: [],
      recoveryActions: [],
      events: []
    };

    await this.persistence.saveRun(run);
    const active = this.executeRun(run).finally(() => {
      this.activeRuns.delete(run.id);
    });
    this.activeRuns.set(run.id, active);
    return run;
  }

  async waitForRun(id: string): Promise<RunRecord | undefined> {
    const active = this.activeRuns.get(id);
    if (active) {
      return active;
    }
    return this.persistence.getRun(id);
  }

  async rerun(id: string): Promise<RunRecord> {
    const existing = await this.persistence.getRun(id);
    if (!existing) {
      throw new Error('Run was not found.');
    }
    return this.startRun({
      workspacePath: existing.workspacePath,
      task: existing.task,
      imagePaths: existing.imagePaths,
      options: existing.options
    });
  }

  private async executeRun(run: RunRecord): Promise<RunRecord> {
    const settings = await this.persistence.getSettings();
    const providers = this.registry.getBundle(settings);
    try {
      run.status = 'running';
      run.gitBefore = await getGitInfo(run.workspacePath);
      await this.saveAndEmit(run, {
        type: 'status',
        message: 'Run started.'
      });

      const plan = await this.runPlanner(run, settings, providers);
      if (run.options.planOnly || plan.route === 'analysis_only') {
        this.skipStep(run, 'assets', 'Not required for this route.');
        this.skipStep(run, 'execute', 'Plan-only or analysis-only run.');
        this.skipStep(run, 'review', 'No execution result to review.');
        run.result = analysisOnlyResult(plan);
        await this.persistence.saveResult(run.id, run.result);
        await this.finishRun(run, 'succeeded');
        return run;
      }

      await this.runAssets(run, settings, providers, plan);

      if (plan.route !== 'assets_only') {
        await this.runExecutor(run, settings, providers, plan);
      } else {
        this.skipStep(run, 'execute', 'Asset-only route.');
        run.result = codexResultSchema.parse({
          summary: 'Asset-only route completed.',
          changed_files: run.assets.map((asset) => asset.outputPath),
          verification_run: [],
          risks: [],
          next_steps: []
        });
        await this.persistence.saveResult(run.id, run.result);
      }

      if (run.options.autoReview && run.result) {
        await this.runReviewer(run, settings, providers);
      } else {
        this.skipStep(run, 'review', 'Auto review disabled.');
      }

      await this.finishRun(run, 'succeeded');
      return run;
    } catch (error) {
      await this.failRun(run, error);
      return run;
    }
  }

  private async runPlanner(
    run: RunRecord,
    settings: AppSettings,
    providers: ProviderBundle
  ): Promise<PlannerOutput> {
    this.startStep(run, 'plan', 'Planning task.');
    await this.persist(run);
    const context = this.providerContext(run, settings);
    const plan = await providers.planner.plan(
      {
        task: run.task,
        workspacePath: run.workspacePath,
        imagePaths: run.imagePaths
      },
      context
    );
    run.plan = plan;
    this.succeedStep(run, 'plan', `Route: ${plan.route}`);
    await this.persistence.savePlan(run.id, plan);
    await this.saveAndEmit(run, {
      type: 'result',
      stepId: 'plan',
      message: 'Planning completed.',
      data: plan
    });
    return plan;
  }

  private async runAssets(
    run: RunRecord,
    settings: AppSettings,
    providers: ProviderBundle,
    plan: PlannerOutput
  ): Promise<void> {
    if (!plan.asset_tasks.length || plan.route === 'executor_only') {
      this.skipStep(run, 'assets', 'No asset tasks requested.');
      await this.persist(run);
      return;
    }

    if (!run.options.autoAssets) {
      this.skipStep(run, 'assets', 'Auto assets disabled.');
      await this.persist(run);
      return;
    }

    this.startStep(run, 'assets', `Generating ${plan.asset_tasks.length} asset(s).`);
    await this.persist(run);

    for (const task of plan.asset_tasks) {
      const asset = await providers.asset.generateAsset(task, this.providerContext(run, settings));
      run.status = 'running';
      run.assets.push(asset);
      await this.saveAndEmit(run, {
        type: 'asset_generated',
        stepId: 'assets',
        message: `Asset ready: ${asset.outputPath}`,
        data: asset
      });
    }

    this.succeedStep(run, 'assets', 'Assets completed.');
    await this.persist(run);
  }

  private async runExecutor(
    run: RunRecord,
    settings: AppSettings,
    providers: ProviderBundle,
    plan: PlannerOutput
  ): Promise<void> {
    this.startStep(run, 'execute', 'Executing repository changes.');
    await this.persist(run);
    const result = await providers.executor.execute(
      {
        prompt: plan.execution_prompt,
        verification: plan.verification,
        imagePaths: run.imagePaths,
        originalTask: run.task
      },
      this.providerContext(run, settings)
    );
    run.result = result;
    this.succeedStep(run, 'execute', result.summary || 'Execution completed.');
    await this.persistence.saveResult(run.id, result);
    await this.saveAndEmit(run, {
      type: 'result',
      stepId: 'execute',
      message: 'Execution completed.',
      data: result
    });
  }

  private async runReviewer(
    run: RunRecord,
    settings: AppSettings,
    providers: ProviderBundle
  ): Promise<void> {
    this.startStep(run, 'review', 'Reviewing result.');
    await this.persist(run);
    const changedFiles = run.result?.changed_files ?? [];
    const review = await providers.reviewer.review(
      {
        task: run.task,
        plan: run.plan,
        result: run.result,
        changedFiles
      },
      this.providerContext(run, settings)
    );
    run.review = review;
    this.succeedStep(run, 'review', review.summary || `Verdict: ${review.verdict}`);
    await this.saveAndEmit(run, {
      type: 'result',
      stepId: 'review',
      message: 'Review completed.',
      data: review
    });
  }

  private providerContext(run: RunRecord, settings: AppSettings): ProviderContext {
    return {
      settings,
      workspacePath: run.workspacePath,
      runId: run.id,
      emit: async (event) => {
        if (event.type === 'manual_asset_waiting') {
          run.status = 'waiting';
          this.setStep(run, 'assets', 'waiting', 'Waiting for manual asset.');
        }
        await this.saveAndEmit(run, event);
      }
    };
  }

  private async finishRun(
    run: RunRecord,
    status: Extract<RunRecord['status'], 'succeeded' | 'failed'>
  ): Promise<void> {
    run.status = status;
    run.gitAfter = await getGitInfo(run.workspacePath);
    run.completedAt = new Date().toISOString();
    run.updatedAt = run.completedAt;
    await this.saveAndEmit(run, {
      type: status === 'succeeded' ? 'result' : 'error',
      message: status === 'succeeded' ? 'Run completed.' : 'Run failed.'
    });
  }

  private async failRun(run: RunRecord, error: unknown): Promise<void> {
    run.status = 'failed';
    run.error = error instanceof Error ? error.message : 'Run failed.';
    run.recoveryActions = error instanceof ProviderRunError ? error.recoveryActions : [];
    run.completedAt = new Date().toISOString();
    run.updatedAt = run.completedAt;
    const activeStep = run.steps.find((step) => step.status === 'running' || step.status === 'waiting');
    if (activeStep) {
      activeStep.status = 'failed';
      activeStep.completedAt = run.completedAt;
      activeStep.detail = run.error;
    }
    run.gitAfter = await getGitInfo(run.workspacePath);
    await this.saveAndEmit(run, {
      type: 'error',
      stepId: activeStep?.id,
      message: run.error,
      data: { recoveryActions: run.recoveryActions }
    });
  }

  private startStep(run: RunRecord, stepId: RunStep['id'], detail: string): void {
    this.setStep(run, stepId, 'running', detail);
  }

  private succeedStep(run: RunRecord, stepId: RunStep['id'], detail: string): void {
    this.setStep(run, stepId, 'succeeded', detail);
  }

  private skipStep(run: RunRecord, stepId: RunStep['id'], detail: string): void {
    this.setStep(run, stepId, 'skipped', detail);
  }

  private setStep(
    run: RunRecord,
    stepId: RunStep['id'],
    status: RunStep['status'],
    detail: string
  ): void {
    const step = run.steps.find((candidate) => candidate.id === stepId);
    if (!step) {
      return;
    }
    step.status = status;
    step.detail = detail;
    const now = new Date().toISOString();
    if (status === 'running' || status === 'waiting') {
      step.startedAt ??= now;
      step.completedAt = undefined;
    } else if (status === 'succeeded' || status === 'failed' || status === 'skipped') {
      step.completedAt = now;
    }
    run.updatedAt = now;
  }

  private async saveAndEmit(
    run: RunRecord,
    event: Omit<RunEvent, 'id' | 'runId' | 'timestamp'>
  ): Promise<void> {
    const fullEvent: RunEvent = {
      id: randomUUID(),
      runId: run.id,
      timestamp: new Date().toISOString(),
      ...event
    };
    run.events = [...run.events, fullEvent].slice(-500);
    run.updatedAt = fullEvent.timestamp;
    await this.persistence.appendRunLog(run.id, fullEvent);
    await this.persist(run);
    this.eventSink?.(fullEvent);
  }

  private async persist(run: RunRecord): Promise<void> {
    await this.persistence.saveRun(run);
  }
}

function analysisOnlyResult(plan: PlannerOutput): CodexResult {
  return codexResultSchema.parse({
    summary: plan.notes || 'Planning completed without execution.',
    changed_files: [],
    verification_run: [],
    risks: [],
    next_steps: plan.verification
  });
}
