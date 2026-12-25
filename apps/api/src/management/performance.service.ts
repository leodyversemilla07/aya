import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { models, rowCount, withTransaction } from '@workspace/db';
import type { z } from 'zod';
import { type AuditActor, writeAudit } from '../audit/audit';
import { rethrowPrismaError } from './management.http';
import type {
  performanceCreateSchema,
  performanceListQuerySchema,
  performanceUpdateSchema,
} from './management.schemas';

type PerformanceListQuery = z.infer<typeof performanceListQuerySchema>;
type PerformanceCreateInput = z.infer<typeof performanceCreateSchema>;
type PerformanceUpdateInput = z.infer<typeof performanceUpdateSchema>;

function withPerformanceDeveloper(records) {
  return records.include('developer', (developer) =>
    developer.select('id', 'name', 'role', 'seniority'),
  );
}

function toPerformance(performance) {
  return {
    id: performance.id,
    developerId: performance.developerId,
    developer: performance.developer,
    period: performance.period,
    velocity: performance.velocity,
    prMergeTime: performance.prMergeTime,
    codeQuality: performance.codeQuality,
    clientRating: performance.clientRating,
    notes: performance.notes,
    createdAt: performance.createdAt,
  };
}

@Injectable()
export class PerformanceService {
  async list(query: PerformanceListQuery) {
    const db = await models();
    let filtered = db.Performance;
    if (query.developerId) filtered = filtered.where({ developerId: query.developerId });
    if (query.period) filtered = filtered.where({ period: query.period });

    const [total, records] = await Promise.all([
      rowCount(filtered),
      withPerformanceDeveloper(filtered)
        .orderBy([(row) => row.period.desc(), (row) => row.createdAt.desc()])
        .offset(query.offset)
        .limit(query.limit)
        .all(),
    ]);

    return {
      total,
      limit: query.limit,
      offset: query.offset,
      items: records.map(toPerformance),
    };
  }

  async get(id: string) {
    const db = await models();
    const performance = await withPerformanceDeveloper(db.Performance.whereUnique({ id })).first();
    if (!performance) throw new NotFoundException(`Performance record "${id}" was not found.`);
    return toPerformance(performance);
  }

  async create(input: PerformanceCreateInput, actor: AuditActor, requestId?: string) {
    await this.ensureDeveloper(input.developerId);
    try {
      const performance = await withTransaction(async (tx) => {
        const created = await tx.Performance.create({
          developerId: input.developerId,
          period: input.period,
          velocity: input.velocity,
          prMergeTime: input.prMergeTime,
          codeQuality: input.codeQuality,
          clientRating: input.clientRating ?? null,
          notes: input.notes?.trim() ? input.notes.trim() : null,
        });
        const loaded = await withPerformanceDeveloper(
          tx.Performance.whereUnique({ id: created.id }),
        ).first();
        if (!loaded) throw new Error('Record not found');
        await writeAudit(tx, actor, {
          action: 'create',
          entityType: 'performance',
          entityId: created.id,
          after: loaded,
          requestId,
        });
        return loaded;
      });
      return toPerformance(performance);
    } catch (error) {
      rethrowPrismaError(error, 'Performance record');
    }
  }

  async update(id: string, input: PerformanceUpdateInput, actor: AuditActor, requestId?: string) {
    const db = await models();
    const existing = await db.Performance.whereUnique({ id }).first();
    if (!existing) throw new NotFoundException(`Performance record "${id}" was not found.`);

    if (input.developerId) await this.ensureDeveloper(input.developerId);

    const data: Record<string, unknown> = {};
    if (input.developerId !== undefined) data.developerId = input.developerId;
    if (input.period !== undefined) data.period = input.period;
    if (input.velocity !== undefined) data.velocity = input.velocity;
    if (input.prMergeTime !== undefined) data.prMergeTime = input.prMergeTime;
    if (input.codeQuality !== undefined) data.codeQuality = input.codeQuality;
    if (input.clientRating !== undefined) data.clientRating = input.clientRating;
    if (input.notes !== undefined) {
      data.notes = input.notes?.trim() ? input.notes.trim() : null;
    }

    try {
      const performance = await withTransaction(async (tx) => {
        if (Object.keys(data).length > 0) {
          const updated = await tx.Performance.where({ id }).updateFirst(data);
          if (!updated) throw new Error('Record not found');
        }
        const loaded = await withPerformanceDeveloper(tx.Performance.whereUnique({ id })).first();
        if (!loaded) throw new Error('Record not found');
        await writeAudit(tx, actor, {
          action: 'update',
          entityType: 'performance',
          entityId: id,
          before: existing,
          after: { ...existing, ...input },
          requestId,
        });
        return loaded;
      });
      return toPerformance(performance);
    } catch (error) {
      rethrowPrismaError(error, 'Performance record');
    }
  }

  async remove(id: string, actor: AuditActor, requestId?: string) {
    const db = await models();
    const performance = await db.Performance.whereUnique({ id }).first();
    if (!performance) throw new NotFoundException(`Performance record "${id}" was not found.`);
    await withTransaction(async (tx) => {
      const deleted = await tx.Performance.where({ id }).deleteFirst();
      if (!deleted) throw new Error('Record not found');
      await writeAudit(tx, actor, {
        action: 'delete',
        entityType: 'performance',
        entityId: id,
        before: performance,
        requestId,
      });
    });
    return { deleted: true, id };
  }

  private async ensureDeveloper(developerId: string) {
    const db = await models();
    const developer = await db.Developer.whereUnique({ id: developerId }).select('id').first();
    if (!developer) {
      throw new BadRequestException(`Developer "${developerId}" does not exist.`);
    }
  }
}
