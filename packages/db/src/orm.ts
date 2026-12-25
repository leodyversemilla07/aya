import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson as postgresContractFromJson } from '@prisma/orm-postgres/static';
import sqlite from '@prisma/orm-sqlite/runtime';
import { contractFromJson as sqliteContractFromJson } from '@prisma/orm-sqlite/static';
import type { Contract } from '../prisma/contract.d.ts';
import sqliteContractJson from '../prisma/contract.json' with { type: 'json' };
import postgresContractJson from '../prisma/contract.postgresql.json' with { type: 'json' };
import { resolveDatabaseUrl } from './database-url.ts';
import { isPostgresProvider } from './filters.ts';
import { adoptClient, peekClient } from './shared-client.ts';

const databaseUrl = process.env.DATABASE_URL ?? 'file:./dev.db';
const usesPostgres = isPostgresProvider(databaseUrl);

function createClient() {
  return usesPostgres
    ? postgres({
        contract: postgresContractFromJson(postgresContractJson as unknown as Contract),
        url: databaseUrl,
      })
    : sqlite({
        contract: sqliteContractFromJson(sqliteContractJson as unknown as Contract),
        path: resolveDatabaseUrl(databaseUrl),
      });
}

/**
 * The Prisma 8 client Better Auth's adapter requires.
 *
 * `prismaAdapter` reads `client.contract` and `client.orm` immediately. The
 * compatibility proxy cannot be passed in its place. This is the same client
 * the rest of the app uses: if a query already opened one, that handle is kept
 * and the extra connection is closed.
 */
const created = peekClient()?.client ?? createClient();
export const ormClient = adoptClient(created, usesPostgres);
if (ormClient !== created) {
  void Promise.resolve(created.close?.()).catch(() => undefined);
}
