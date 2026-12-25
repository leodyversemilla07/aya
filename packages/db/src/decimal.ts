import { isPostgresProvider } from './filters.ts';

/**
 * Value a Prisma 8 Decimal write accepts.
 *
 * PostgreSQL `pg/numeric-bignumber@1` accepts only a BigNumber from
 * `@prisma/orm-postgres/runtime`. SQLite `sqlite/decimal@1` accepts decimal text.
 */
export async function decimalValue(value: string | number | bigint) {
  const text = String(value);
  if (!isPostgresProvider()) return text;
  const { BigNumber } = await import('@prisma/orm-postgres/runtime');
  return new BigNumber(text);
}
