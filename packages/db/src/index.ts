import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from '../.prisma/client';

export type {
  AlertDelivery,
  Assignment,
  AuditLog,
  Client,
  Contact,
  Contract,
  Conversation,
  Developer,
  Escalation,
  EscalationChannel,
  EscalationPolicy,
  EscalationPolicyTarget,
  Message,
  Notification,
  NotificationRead,
  Performance,
  Skill,
  StaffingAlert,
  User,
  WorkerLease,
} from '../.prisma/client';
export { Prisma } from '../.prisma/client';

export {
  type CaseInsensitiveContainsFilter,
  containsIgnoreCase,
  isPostgresProvider,
} from './filters.js';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL ?? 'file:./dev.db',
});

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
