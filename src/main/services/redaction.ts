import type { AppSettings } from '../../shared/schemas';

const SECRET_NAMES = ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'ANTHROPIC_API_KEY'];

export function redactSecrets(value: string, settings?: Pick<AppSettings, 'geminiApiKey'>): string {
  let redacted = value;
  const candidates = [
    settings?.geminiApiKey,
    ...SECRET_NAMES.map((name) => process.env[name])
  ].filter((candidate): candidate is string => Boolean(candidate && candidate.length > 3));

  for (const secret of candidates) {
    redacted = redacted.split(secret).join('[redacted]');
  }

  return redacted
    .replace(/(GEMINI_API_KEY|GOOGLE_API_KEY|ANTHROPIC_API_KEY)=([^\s]+)/gu, '$1=[redacted]')
    .replace(/(api[_-]?key["']?\s*[:=]\s*["']?)([^"',\s]+)/giu, '$1[redacted]');
}

export function sanitizeEnvForDiagnostics(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const sanitized: NodeJS.ProcessEnv = { ...env };
  for (const name of SECRET_NAMES) {
    if (sanitized[name]) {
      sanitized[name] = '[redacted]';
    }
  }
  return sanitized;
}
