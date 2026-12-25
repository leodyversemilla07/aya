import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { contains, models, or, rowCount, withTransaction } from '@workspace/db';
import type { z } from 'zod';
import { type AuditActor, writeAudit } from '../audit/audit';
import { normalizeUserRole } from '../auth/roles';
import type {
  adminUserListQuerySchema,
  auditLogListQuerySchema,
  updateUserRoleSchema,
} from './admin.schemas';

type AdminUserListQuery = z.infer<typeof adminUserListQuerySchema>;
type AuditLogListQuery = z.infer<typeof auditLogListQuerySchema>;
type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;

function parseState(value: string | null): unknown {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function userSummary(user: {
  id: string;
  name: string;
  email: string;
  role: string;
  updatedAt: Date;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    updatedAt: user.updatedAt,
  };
}

@Injectable()
export class AdminService {
  async listUsers(query: AdminUserListQuery) {
    const db = await models();
    let filtered = db.User;
    if (query.search) {
      const search = query.search;
      filtered = filtered.where((row) =>
        or(contains(row.name, search) as any, contains(row.email, search) as any),
      );
    }
    if (query.role) filtered = filtered.where({ role: query.role });

    const [total, users] = await Promise.all([
      rowCount(filtered),
      filtered
        .select('id', 'name', 'email', 'emailVerified', 'role', 'createdAt', 'updatedAt')
        .orderBy((row) => row.createdAt.desc())
        .offset(query.offset)
        .limit(query.limit)
        .all(),
    ]);

    return {
      total,
      limit: query.limit,
      offset: query.offset,
      items: users.map((user) => ({
        ...user,
        role: normalizeUserRole(user.role),
      })),
    };
  }

  async updateUserRole(
    id: string,
    input: UpdateUserRoleInput,
    actor: AuditActor,
    requestId?: string,
  ) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const updated = await withTransaction(
          async (tx) => {
            const existing = await tx.User.whereUnique({ id }).first();
            if (!existing) throw new NotFoundException(`User "${id}" was not found.`);

            const currentRole = normalizeUserRole(existing.role);
            if (currentRole === input.role) {
              return { ...userSummary(existing), role: currentRole };
            }

            if (currentRole === 'admin') {
              const adminCount = await rowCount(tx.User.where({ role: 'admin' }));
              if (adminCount <= 1) {
                throw new BadRequestException(
                  'The workspace must keep at least one administrator.',
                );
              }
            }

            const user = await tx.User.where({ id }).updateFirst({ role: input.role });
            if (!user) throw new Error('Record not found');
            await writeAudit(tx, actor, {
              action: 'update',
              entityType: 'user',
              entityId: id,
              before: { id: existing.id, email: existing.email, role: currentRole },
              after: { id: user.id, email: user.email, role: input.role },
              requestId,
            });
            return userSummary(user);
          },
          { isolationLevel: 'Serializable' },
        );

        return { ...updated, role: normalizeUserRole(updated.role) };
      } catch (error) {
        // Serializable role changes can conflict when two administrators are
        // demoted concurrently. Retry once so the final admin check remains
        // authoritative under concurrent requests.
        const prismaError = error as { code?: string };
        if (prismaError.code === 'P2034' && attempt === 0) {
          continue;
        }
        throw error as Error;
      }
    }

    throw new Error('The role update could not be completed.');
  }

  async listAuditLogs(query: AuditLogListQuery) {
    const db = await models();
    let filtered = db.AuditLog;
    if (query.action) filtered = filtered.where({ action: query.action });
    if (query.entityType) filtered = filtered.where({ entityType: query.entityType });
    if (query.entityId) filtered = filtered.where({ entityId: query.entityId });
    if (query.actorId) filtered = filtered.where({ actorId: query.actorId });

    const [total, logs] = await Promise.all([
      rowCount(filtered),
      filtered
        .include('actor', (actor) => actor.select('id', 'name', 'email', 'role'))
        .orderBy((row) => row.createdAt.desc())
        .offset(query.offset)
        .limit(query.limit)
        .all(),
    ]);

    return {
      total,
      limit: query.limit,
      offset: query.offset,
      items: logs.map((log) => ({
        id: log.id,
        actor: log.actor
          ? {
              id: log.actor.id,
              name: log.actor.name,
              email: log.actor.email,
              role: normalizeUserRole(log.actor.role),
            }
          : null,
        actorType: log.actorType,
        actorName: log.actorName,
        actorKey: log.actorKey,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        before: parseState(log.beforeState),
        after: parseState(log.afterState),
        requestId: log.requestId,
        createdAt: log.createdAt,
      })),
    };
  }
}
