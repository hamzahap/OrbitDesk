import { appendFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  defaultSettings,
  providerStatusSchema,
  runRecordSchema,
  settingsSchema,
  type AppSettings,
  type CodexResult,
  type PlannerOutput,
  type ProviderCommandDiagnostic,
  type ProviderStatus,
  type RunEvent,
  type RunRecord
} from '../../shared/schemas';
import { readJsonFile, writeJsonFile } from '../utils/jsonFiles';

export class PersistenceService {
  readonly rootPath: string;
  private readonly runsPath: string;
  private readonly providerChecksPath: string;

  constructor(rootPath: string) {
    this.rootPath = rootPath;
    this.runsPath = join(rootPath, 'runs');
    this.providerChecksPath = join(rootPath, 'provider-checks');
  }

  async init(): Promise<void> {
    await mkdir(this.runsPath, { recursive: true });
    await mkdir(this.providerChecksPath, { recursive: true });
  }

  async getSettings(): Promise<AppSettings> {
    const filePath = join(this.rootPath, 'settings.json');
    const stored = await readJsonFile(filePath, settingsSchema.partial().passthrough());
    return settingsSchema.parse({ ...defaultSettings(), ...(stored ?? {}) });
  }

  async saveSettings(settings: AppSettings): Promise<AppSettings> {
    const parsed = settingsSchema.parse(settings);
    await writeJsonFile(join(this.rootPath, 'settings.json'), parsed);
    return parsed;
  }

  async saveRun(run: RunRecord): Promise<void> {
    await writeJsonFile(this.runFile(run.id), runRecordSchema.parse(run));
  }

  async getRun(id: string): Promise<RunRecord | undefined> {
    return readJsonFile(this.runFile(id), runRecordSchema);
  }

  async listRuns(): Promise<RunRecord[]> {
    await mkdir(this.runsPath, { recursive: true });
    const names = await readdir(this.runsPath);
    const runs: RunRecord[] = [];
    for (const name of names) {
      if (!name.endsWith('.json') || /-(plan|result)\.json$/u.test(name)) {
        continue;
      }
      const run = await readJsonFile(join(this.runsPath, name), runRecordSchema);
      if (run) {
        runs.push(run);
      }
    }
    return runs.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async appendRunLog(runId: string, event: RunEvent): Promise<void> {
    await mkdir(this.runsPath, { recursive: true });
    await appendFile(this.logFile(runId), `${JSON.stringify(event)}\n`, 'utf8');
  }

  async savePlan(runId: string, plan: PlannerOutput): Promise<void> {
    await writeJsonFile(join(this.runsPath, `${runId}-plan.json`), plan);
  }

  async saveResult(runId: string, result: CodexResult): Promise<void> {
    await writeJsonFile(join(this.runsPath, `${runId}-result.json`), result);
  }

  async saveProviderCheckLog(statuses: ProviderStatus[]): Promise<void> {
    const checkedAt = new Date().toISOString();
    const safeName = checkedAt.replace(/[:.]/gu, '-');
    await writeJsonFile(join(this.providerChecksPath, `${safeName}.json`), {
      checkedAt,
      statuses: statuses.map((status) => providerStatusSchema.parse(status))
    });
  }

  async saveProviderDoctorLog(result: ProviderCommandDiagnostic): Promise<void> {
    const checkedAt = new Date().toISOString();
    const safeName = checkedAt.replace(/[:.]/gu, '-');
    await writeJsonFile(join(this.providerChecksPath, `${safeName}-claude-doctor.json`), {
      checkedAt,
      result
    });
  }

  private runFile(id: string): string {
    return join(this.runsPath, `${id}.json`);
  }

  private logFile(id: string): string {
    return join(this.runsPath, `${id}.log`);
  }
}
