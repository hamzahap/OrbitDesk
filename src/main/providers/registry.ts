import type { AppSettings, ProviderStatus } from '../../shared/schemas';
import type { ProviderBundle, ProviderRegistry } from './types';
import {
  MockAssetProvider,
  MockExecutorProvider,
  MockPlannerProvider,
  MockReviewerProvider
} from './mockProviders';
import { ClaudeExecutorProvider, ClaudePlannerProvider, ClaudeReviewerProvider } from './claudeProvider';
import { CodexExecutorProvider, CodexPlannerProvider, CodexReviewerProvider } from './codexExecutor';
import {
  GeminiApiAssetProvider,
  GeminiExecutorProvider,
  GeminiPlannerProvider,
  GeminiReviewerProvider,
  ManualGeminiAssetProvider
} from './geminiProvider';
import { ProviderHealthService } from '../services/providerHealth';

export class DefaultProviderRegistry implements ProviderRegistry {
  constructor(private readonly health = new ProviderHealthService()) {}

  getBundle(settings: AppSettings): ProviderBundle {
    if (settings.demoMode) {
      return {
        planner: new MockPlannerProvider(),
        asset: new MockAssetProvider(),
        executor: new MockExecutorProvider(),
        reviewer: new MockReviewerProvider()
      };
    }

    return {
      planner: selectPlannerProvider(settings),
      asset: selectAssetProvider(settings),
      executor: selectExecutorProvider(settings),
      reviewer: selectReviewerProvider(settings)
    };
  }

  async checkAll(settings: AppSettings): Promise<ProviderStatus[]> {
    const [
      demoPlanner,
      codex,
      claude,
      geminiApi,
      geminiManual,
      demoExecutor,
      demoReviewer
    ] = await Promise.all([
      new MockPlannerProvider().check(settings),
      this.health.checkCodex(settings, 'planner', 'Codex planner'),
      this.health.checkClaude(settings, 'planner', 'Claude planner'),
      this.health.checkGeminiApi(settings),
      this.health.checkGeminiManual(),
      new MockExecutorProvider().check(settings),
      new MockReviewerProvider().check(settings)
    ]);

    return [
      demoPlanner,
      codex,
      claude,
      cloneProviderStatus(geminiApi, 'planner', 'Gemini planner'),
      geminiManual,
      demoExecutor,
      cloneProviderStatus(codex, 'executor', 'Codex executor'),
      cloneProviderStatus(claude, 'executor', 'Claude executor'),
      cloneProviderStatus(geminiApi, 'executor', 'Gemini executor'),
      demoReviewer,
      cloneProviderStatus(codex, 'reviewer', 'Codex reviewer'),
      cloneProviderStatus(claude, 'reviewer', 'Claude reviewer'),
      cloneProviderStatus(geminiApi, 'reviewer', 'Gemini reviewer'),
      geminiApi,
      kimiPlaceholder()
    ];
  }
}

function cloneProviderStatus(
  status: ProviderStatus,
  kind: ProviderStatus['kind'],
  label: string
): ProviderStatus {
  return {
    ...status,
    kind,
    label
  };
}

function selectAssetProvider(settings: AppSettings): GeminiApiAssetProvider | ManualGeminiAssetProvider | MockAssetProvider {
  if (settings.assetProvider === 'gemini-api') {
    return new GeminiApiAssetProvider();
  }
  if (settings.assetProvider === 'gemini-manual') {
    return new ManualGeminiAssetProvider();
  }
  return new MockAssetProvider();
}

function selectPlannerProvider(
  settings: AppSettings
): ClaudePlannerProvider | CodexPlannerProvider | GeminiPlannerProvider | MockPlannerProvider {
  if (settings.plannerProvider === 'codex') {
    return new CodexPlannerProvider();
  }
  if (settings.plannerProvider === 'claude') {
    return new ClaudePlannerProvider();
  }
  if (settings.plannerProvider === 'gemini-api') {
    return new GeminiPlannerProvider();
  }
  return new MockPlannerProvider();
}

function selectExecutorProvider(
  settings: AppSettings
): ClaudeExecutorProvider | CodexExecutorProvider | GeminiExecutorProvider | MockExecutorProvider {
  if (settings.executorProvider === 'codex') {
    return new CodexExecutorProvider();
  }
  if (settings.executorProvider === 'claude') {
    return new ClaudeExecutorProvider();
  }
  if (settings.executorProvider === 'gemini-api') {
    return new GeminiExecutorProvider();
  }
  return new MockExecutorProvider();
}

function selectReviewerProvider(
  settings: AppSettings
): ClaudeReviewerProvider | CodexReviewerProvider | GeminiReviewerProvider | MockReviewerProvider {
  if (settings.reviewerProvider === 'claude') {
    return new ClaudeReviewerProvider();
  }
  if (settings.reviewerProvider === 'codex') {
    return new CodexReviewerProvider();
  }
  if (settings.reviewerProvider === 'gemini-api') {
    return new GeminiReviewerProvider();
  }
  return new MockReviewerProvider();
}

function kimiPlaceholder(): ProviderStatus {
  return {
    id: 'kimi',
    label: 'Kimi placeholder',
    kind: 'utility',
    installed: false,
    authenticated: false,
    available: false,
    state: 'missing',
    mode: 'disabled',
    recoveryActions: ['Kimi is intentionally disabled in v1. No unofficial integration is included.']
  };
}
