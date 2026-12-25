import { clientUsesPostgres, getDatabaseClient } from './runtime-client.ts';

/**
 * The Prisma 8 model map for the open client.
 *
 * Postgres always addresses models by schema: `db.orm.public.Developer`.
 * SQLite has no schemas, so the same models are `db.orm.Developer`.
 * Queries after this use the Prisma 8 collection API, not Prisma 7 delegates.
 */
export async function models(): Promise<any> {
  const client = await getDatabaseClient();
  return modelMap(client);
}

/** Runs `fn` inside `client.transaction`. Every query must use the `tx` models. */
export async function withTransaction<T>(
  fn: (models: any) => Promise<T>,
  options?: { isolationLevel?: string; timeout?: number },
): Promise<T> {
  const client = await getDatabaseClient();
  return client.transaction(async (tx: any) => fn(modelMap(tx)), options);
}

/** `count` is an aggregate, not a collection terminal. */
export async function rowCount(collection: any): Promise<number> {
  const result = await collection.aggregate((agg: any) => ({ count: agg.count() }));
  return Number(result?.count ?? 0);
}

export async function closeDatabase(): Promise<void> {
  const client = await getDatabaseClient();
  await client.close?.();
}

export async function executeRaw(
  strings: TemplateStringsArray,
  ...values: unknown[]
): Promise<number> {
  const client = await getDatabaseClient();
  const statement = client.raw.sql(
    strings,
    ...values.map((value) => (value instanceof Date ? value.toISOString() : value)),
  );
  const result = await client.execute(statement.affectedCount().build());
  return Number(result?.affectedRows ?? result ?? 0);
}

export function isUniqueConflict(error: unknown): boolean {
  return /unique|duplicate key/i.test(error instanceof Error ? error.message : String(error));
}

function modelMap(handle: any): any {
  const orm = handle?.orm;
  if (clientUsesPostgres() && orm?.public) return orm.public;
  return orm;
}
