import 'dotenv/config';
import { defineConfig as ormConfig } from '@prisma/orm-postgres/config';
import { definePrismaConfig } from 'prisma/config';

export default definePrismaConfig({
  orm: ormConfig({
    contract: './prisma/contract.postgresql.prisma',
    db: { connection: process.env.DATABASE_URL ?? 'postgresql://aya:aya@localhost:5432/aya' },
    migrations: { dir: './prisma/migrations-postgresql' },
  }),
});
