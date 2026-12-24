import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';

function findWorkspaceRoot(): string {
  let directory = process.cwd();
  while (true) {
    if (existsSync(join(directory, 'pnpm-workspace.yaml'))) return directory;
    const parent = dirname(directory);
    if (parent === directory) return process.cwd();
    directory = parent;
  }
}

// Prisma CLI resolves relative SQLite URLs from packages/db (the directory
// containing prisma.config.ts). Resolve them the same way at runtime so every
// process shares one database regardless of its working directory.
export function resolveDatabaseUrl(url: string): string {
  if (!url.startsWith('file:')) return url;
  const filePath = url.slice('file:'.length);
  if (filePath.startsWith('//') || isAbsolute(filePath)) return url;
  const databaseRoot = resolve(findWorkspaceRoot(), 'packages/db');
  return `file:${resolve(databaseRoot, filePath)}`;
}
