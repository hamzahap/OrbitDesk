export function parseJsonFromText(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Provider returned empty output.');
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    const extracted = extractFirstJsonValue(trimmed);
    if (!extracted) {
      throw new Error('Provider output did not contain valid JSON.');
    }
    return JSON.parse(extracted);
  }
}

export function extractFirstJsonValue(text: string): string | undefined {
  const start = findJsonStart(text);
  if (start < 0) {
    return undefined;
  }

  const opener = text[start];
  const closer = opener === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === opener) {
      depth += 1;
    } else if (char === closer) {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, index + 1);
      }
    }
  }

  return undefined;
}

function findJsonStart(text: string): number {
  const objectStart = text.indexOf('{');
  const arrayStart = text.indexOf('[');
  if (objectStart < 0) {
    return arrayStart;
  }
  if (arrayStart < 0) {
    return objectStart;
  }
  return Math.min(objectStart, arrayStart);
}
