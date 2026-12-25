import type { Contract } from '../prisma/contract.d.ts';
import { resolveDatabaseUrl } from './database-url.ts';
import { isPostgresProvider } from './filters.ts';
import { adoptClient, peekClient } from './shared-client.ts';

let pending: Promise<any> | null = null;

/** Whether the shared client, or the current DATABASE_URL, is PostgreSQL. */
export function clientUsesPostgres(): boolean {
  return peekClient()?.postgres ?? isPostgresProvider(process.env.DATABASE_URL);
}

/**
 * The process-wide Prisma 8 client. Reuses the client Better Auth opened, and
 * otherwise opens one on first query.
 */
export function getDatabaseClient(): Promise<any> {
  const existing = peekClient();
  if (existing) return Promise.resolve(existing.client);
  pending ??= openClient();
  return pending;
}

async function openClient(): Promise<any> {
  const existing = peekClient();
  if (existing) return existing.client;

  const databaseUrl = process.env.DATABASE_URL ?? 'file:./dev.db';
  const postgres = isPostgresProvider(databaseUrl);
  const created = postgres ? await openPostgres(databaseUrl) : await openSqlite(databaseUrl);
  const winner = adoptClient(created, postgres);
  if (winner !== created) await created.close?.();
  return winner;
}

async function openSqlite(databaseUrl: string): Promise<any> {
  const sqlite = (await import('@prisma/orm-sqlite/runtime')).default;
  const { contractFromJson } = await import('@prisma/orm-sqlite/static');
  const contractJson = (await import('../prisma/contract.json', { with: { type: 'json' } }))
    .default;
  return sqlite({
    contract: contractFromJson(contractJson as unknown as Contract),
    path: resolveDatabaseUrl(databaseUrl),
  });
}

async function openPostgres(databaseUrl: string): Promise<any> {
  const postgres = (await import('@prisma/orm-postgres/runtime')).default;
  const pg = (await import('@prisma/orm-postgres/static')) as {
    contractFromJson: <T extends Contract>(json: unknown) => T;
  };
  const pgJson = (await import('../prisma/contract.postgresql.json', { with: { type: 'json' } }))
    .default;
  return postgres({
    contract: pg.contractFromJson<Contract>(pgJson),
    url: databaseUrl,
  });
}
