import { basename, isAbsolute, relative, resolve } from 'node:path';

export function resolveInside(basePath: string, relativePath: string): string {
  if (isAbsolute(relativePath)) {
    throw new Error('Expected a relative path inside the workspace.');
  }

  const base = resolve(basePath);
  const target = resolve(base, relativePath);
  const rel = relative(base, target);

  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error('Path escapes the selected workspace.');
  }

  return target;
}

export function safeOutputFileName(outputPath: string): string {
  const name = basename(outputPath);
  if (!name || name === '.' || name === '..') {
    throw new Error('Asset output path must include a file name.');
  }

  return name;
}
