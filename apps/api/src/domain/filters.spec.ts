import { containsIgnoreCase, isPostgresProvider } from '@workspace/db';

describe('database string filters', () => {
  describe('isPostgresProvider', () => {
    it('recognises PostgreSQL connection strings', () => {
      expect(isPostgresProvider('postgresql://user:pass@localhost:5432/aya')).toBe(true);
      expect(isPostgresProvider('postgres://user:pass@localhost:5432/aya')).toBe(true);
      expect(isPostgresProvider('POSTGRESQL://user:pass@localhost:5432/aya')).toBe(true);
    });

    it('treats SQLite URLs as non-PostgreSQL', () => {
      expect(isPostgresProvider('file:./dev.db')).toBe(false);
      expect(isPostgresProvider('')).toBe(false);
    });
  });

  describe('containsIgnoreCase', () => {
    it('returns a case-insensitive contains pattern', () => {
      expect(containsIgnoreCase('aya')).toEqual({ pattern: '%aya%' });
    });
  });
});
