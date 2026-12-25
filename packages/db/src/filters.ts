/**
 * Prisma filters that behave the same way on every supported database.
 *
 * SQLite and PostgreSQL disagree about string matching: SQLite's `LIKE` is
 * already case-insensitive for ASCII, while PostgreSQL's `LIKE` is
 * case-sensitive and needs `ILIKE`. Prisma 8 exposes both through the `.like()`
 * and `.ilike()` field operators, which work on SQLite and PostgreSQL alike.
 */

/** A case-insensitive "contains" pattern, usable with `.like()` or `.ilike()`. */
export interface CaseInsensitiveContainsFilter {
  pattern: string;
}

/** Reports whether the configured datasource is PostgreSQL. */
export function isPostgresProvider(
  databaseUrl: string | undefined = process.env.DATABASE_URL,
): boolean {
  return /^postgres(ql)?:\/\//i.test(databaseUrl ?? '');
}

/**
 * Builds a case-insensitive "contains" pattern for a search value, so the same
 * query returns the same rows on SQLite and PostgreSQL. Use with `.ilike()`
 * (PostgreSQL) or `.like()` (SQLite, which is already case-insensitive for ASCII).
 */
export function containsIgnoreCase(value: string): CaseInsensitiveContainsFilter {
  return { pattern: `%${value}%` };
}

/** Case-insensitive contains on a Prisma 8 field proxy. */
export function contains(
  field: { like: (pattern: string) => unknown; ilike?: (pattern: string) => unknown },
  value: string,
) {
  const pattern = `%${value}%`;
  return typeof field.ilike === 'function' ? field.ilike(pattern) : field.like(pattern);
}
