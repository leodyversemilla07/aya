import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { closeDatabase, models } from '@workspace/db';

const dbRoot = resolve(__dirname, '../../../packages/db');

describe('PostgreSQL compatibility', () => {
  it('keeps the generated schema and migrations aligned for conversation ownership', async () => {
    const schema = await readFile(resolve(dbRoot, 'prisma/schema.postgresql.prisma'), 'utf8');
    const migration = await readFile(
      resolve(dbRoot, 'prisma/migrations-postgresql/app/20261224T1216_init/migration.ts'),
      'utf8',
    );

    expect(schema).toContain('accessSubject String?');
    expect(schema).toContain('@@index([accessSubject])');
    expect(migration).toContain("col('accessSubject'");
    expect(migration).toContain('Conversation_accessSubject_idx');
  });

  const postgresUrl = process.env.POSTGRES_TEST_DATABASE_URL;
  (postgresUrl ? it : it.skip)('runs a PostgreSQL query and ownership round trip', async () => {
    const subject = `postgres-test:${Date.now()}`;

    try {
      const db = await models();
      const conversation = await db.Conversation.create({
        title: 'PostgreSQL compatibility test',
        accessSubject: subject,
      });
      const found = await db.Conversation.where({ accessSubject: subject }).first();
      expect(found?.id).toBe(conversation.id);
      await db.Conversation.where({ id: conversation.id }).deleteFirst();
    } finally {
      await closeDatabase();
    }
  });
});
