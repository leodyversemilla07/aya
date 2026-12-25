import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson as postgresContractFromJson } from '@prisma/orm-postgres/static';
import sqlite from '@prisma/orm-sqlite/runtime';
import { contractFromJson as sqliteContractFromJson } from '@prisma/orm-sqlite/static';
import type { Contract } from '../prisma/contract.d.ts';
import sqliteContractJson from '../prisma/contract.json' with { type: 'json' };
import postgresContractJson from '../prisma/contract.postgresql.json' with { type: 'json' };
import { resolveDatabaseUrl } from './database-url.ts';
import { isPostgresProvider } from './filters.ts';

const databaseUrl = process.env.DATABASE_URL ?? 'file:./dev.db';

/**
 * The Prisma 8 client Better Auth's adapter requires.
 *
 * `prismaAdapter` reads `client.contract` and `client.orm` immediately. The
 * compatibility proxy in `index.ts` cannot be passed in its place.
 */
export const ormClient = isPostgresProvider(databaseUrl)
  ? postgres({
      contract: postgresContractFromJson(postgresContractJson as unknown as Contract),
      url: databaseUrl,
    })
  : sqlite({
      contract: sqliteContractFromJson(sqliteContractJson as unknown as Contract),
      path: resolveDatabaseUrl(databaseUrl),
    });
