import type { AppSettings, ProviderStatus } from '../../shared/schemas';
import type { ProviderBundle, ProviderRegistry } from './types';
import {
  MockAssetProvider,
  MockExecutorProvider,
  MockPlannerProvider,
  MockReviewerProvider
} from './mockProviders';
import { ClaudePlannerProvider, ClaudeReviewerProvider } from './claudeProvider';
import { CodexExecutorProvider, CodexReviewerProvider } from './codexExecutor';
import { GeminiApiAssetProvider, ManualGeminiAssetProvider } from './geminiProvider';

export class DefaultProviderRegistry implements ProviderRegistry {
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
      planner:
        settings.plannerProvider === 'claude' ? new ClaudePlannerProvider() : new MockPlannerProvider(),
      asset: selectAssetProvider(settings),
      executor:
        settings.executorProvider === 'codex' ? new CodexExecutorProvider() : new MockExecutorProvider(),
      reviewer: selectReviewerProvider(settings)
    };
  }

  async checkAll(settings: AppSettings): Promise<ProviderStatus[]> {
    const providers = [
      new MockPlannerProvider().check(settings),
      new ClaudePlannerProvider().check(settings),
      new GeminiApiAssetProvider().check(settings),
      new ManualGeminiAssetProvider().check(settings),
      new MockExecutorProvider().check(settings),
      new CodexExecutorProvider().check(settings),
      new MockReviewerProvider().check(settings),
      new ClaudeReviewerProvider().check(settings),
      new CodexReviewerProvider().check(settings),
      Promise.resolve(kimiPlaceholder())
    ];
    return Promise.all(providers);
  }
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

function selectReviewerProvider(settings: AppSettings): ClaudeReviewerProvider | CodexReviewerProvider | MockReviewerProvider {
  if (settings.reviewerProvider === 'claude') {
    return new ClaudeReviewerProvider();
  }
  if (settings.reviewerProvider === 'codex') {
    return new CodexReviewerProvider();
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
    mode: 'disabled',
    recoveryActions: ['Kimi is intentionally disabled in v1. No unofficial integration is included.']
  };
}
