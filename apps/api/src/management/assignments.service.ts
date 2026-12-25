import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, models, not, or, rowCount, withTransaction } from '@workspace/db';
import type { z } from 'zod';
import { type AuditActor, writeAudit } from '../audit/audit';
import { syncBenchState } from '../domain/bench-state';
import { OCCUPIED_ASSIGNMENT_STATUSES, occupiedAssignment, startOfToday } from '../domain/staffing';
import { emptyToNull, rethrowPrismaError } from './management.http';
import type {
  assignmentCreateSchema,
  assignmentListQuerySchema,
  assignmentUpdateSchema,
} from './management.schemas';

type AssignmentListQuery = z.infer<typeof assignmentListQuerySchema>;
type AssignmentCreateInput = z.infer<typeof assignmentCreateSchema>;
type AssignmentUpdateInput = z.infer<typeof assignmentUpdateSchema>;

function withAssignmentParties(assignments) {
  return assignments
    .include('developer', (developer) => developer.select('id', 'name', 'role', 'seniority'))
    .include('client', (client) => client.select('id', 'name', 'industry'));
}

function toAssignment(assignment) {
  return {
    id: assignment.id,
    developerId: assignment.developerId,
    developer: assignment.developer,
    clientId: assignment.clientId,
    client: assignment.client,
    projectName: assignment.projectName,
    status: assignment.status,
    startDate: assignment.startDate,
    endDate: assignment.endDate,
    jiraBoardUrl: assignment.jiraBoardUrl,
    githubRepoUrl: assignment.githubRepoUrl,
    createdAt: assignment.createdAt,
    updatedAt: assignment.updatedAt,
  };
}

@Injectable()
export class AssignmentsService {
  async list(query: AssignmentListQuery) {
    const today = startOfToday();
    const db = await models();
    let filtered = db.Assignment;

    if (query.status) filtered = filtered.where({ status: query.status });
    if (query.clientId) filtered = filtered.where({ clientId: query.clientId });
    if (query.developerId) filtered = filtered.where({ developerId: query.developerId });
    if (query.active === true) {
      filtered = filtered.where((row) => occupiedAssignment(row, today));
    }
    if (query.active === false) {
      filtered = filtered.where((row) => not(occupiedAssignment(row, today)));
    }

    const [total, assignments] = await Promise.all([
      rowCount(filtered),
      withAssignmentParties(filtered)
        .orderBy([(row) => row.startDate.desc(), (row) => row.createdAt.desc()])
        .offset(query.offset)
        .limit(query.limit)
        .all(),
    ]);

    return {
      total,
      limit: query.limit,
      offset: query.offset,
      items: assignments.map(toAssignment),
    };
  }

  async get(id: string) {
    const db = await models();
    const assignment = await withAssignmentParties(db.Assignment.whereUnique({ id })).first();
    if (!assignment) throw new NotFoundException(`Assignment "${id}" was not found.`);
    return toAssignment(assignment);
  }

  async create(input: AssignmentCreateInput, actor: AuditActor, requestId?: string) {
    await this.ensureRelations(input.developerId, input.clientId);
    try {
      const assignment = await withTransaction(async (tx) => {
        if (input.status !== 'completed') {
          await this.ensureNoCurrentAssignment(tx, input.developerId);
        }
        const created = await tx.Assignment.create({
          developerId: input.developerId,
          clientId: input.clientId,
          projectName: input.projectName,
          status: input.status,
          startDate: input.startDate,
          endDate: input.endDate ?? null,
          jiraBoardUrl: emptyToNull(input.jiraBoardUrl),
          githubRepoUrl: emptyToNull(input.githubRepoUrl),
        });
        const loaded = await withAssignmentParties(
          tx.Assignment.whereUnique({ id: created.id }),
        ).first();
        if (!loaded) throw new Error('Record not found');

        await syncBenchState(tx, input.developerId);
        await writeAudit(tx, actor, {
          action: 'create',
          entityType: 'assignment',
          entityId: created.id,
          after: loaded,
          requestId,
        });

        return loaded;
      });
      return toAssignment(assignment);
    } catch (error) {
      rethrowPrismaError(error, 'Assignment');
    }
  }

  async update(id: string, input: AssignmentUpdateInput, actor: AuditActor, requestId?: string) {
    const db = await models();
    const existing = await db.Assignment.whereUnique({ id }).first();
    if (!existing) throw new NotFoundException(`Assignment "${id}" was not found.`);

    if (input.developerId || input.clientId) {
      await this.ensureRelations(
        input.developerId ?? existing.developerId,
        input.clientId ?? existing.clientId,
      );
    }

    const startDate = input.startDate ?? existing.startDate;
    const endDate = input.endDate === undefined ? existing.endDate : input.endDate;
    if (endDate && endDate < startDate) {
      throw new BadRequestException('endDate must be on or after startDate.');
    }

    const data: Record<string, unknown> = {};
    if (input.developerId !== undefined) data.developerId = input.developerId;
    if (input.clientId !== undefined) data.clientId = input.clientId;
    if (input.projectName !== undefined) data.projectName = input.projectName;
    if (input.status !== undefined) data.status = input.status;
    if (input.startDate !== undefined) data.startDate = input.startDate;
    if (input.endDate !== undefined) data.endDate = input.endDate;
    if (input.jiraBoardUrl !== undefined) data.jiraBoardUrl = emptyToNull(input.jiraBoardUrl);
    if (input.githubRepoUrl !== undefined) data.githubRepoUrl = emptyToNull(input.githubRepoUrl);

    try {
      const assignment = await withTransaction(async (tx) => {
        const targetDeveloperId = input.developerId ?? existing.developerId;
        const targetStatus = input.status ?? existing.status;
        const targetStartDate = input.startDate ?? existing.startDate;
        const targetEndDate = input.endDate === undefined ? existing.endDate : input.endDate;
        if (targetStatus !== 'completed') {
          await this.ensureNoOverlappingAssignment(
            tx,
            targetDeveloperId,
            targetStartDate,
            targetEndDate,
            id,
          );
        }
        if (Object.keys(data).length > 0) {
          const updated = await tx.Assignment.where({ id }).updateFirst(data);
          if (!updated) throw new Error('Record not found');
        }
        const loaded = await withAssignmentParties(tx.Assignment.whereUnique({ id })).first();
        if (!loaded) throw new Error('Record not found');

        // Reassigning an assignment moves the developer, so both the previous
        // and the new owner need their bench state reconciled.
        await syncBenchState(tx, targetDeveloperId);
        if (existing.developerId !== targetDeveloperId) {
          await syncBenchState(tx, existing.developerId);
        }
        await writeAudit(tx, actor, {
          action: 'update',
          entityType: 'assignment',
          entityId: id,
          before: existing,
          after: { ...existing, ...input },
          requestId,
        });

        return loaded;
      });
      return toAssignment(assignment);
    } catch (error) {
      rethrowPrismaError(error, 'Assignment');
    }
  }

  async remove(id: string, actor: AuditActor, requestId?: string) {
    const db = await models();
    const assignment = await db.Assignment.whereUnique({ id }).first();
    if (!assignment) throw new NotFoundException(`Assignment "${id}" was not found.`);
    await withTransaction(async (tx) => {
      const deleted = await tx.Assignment.where({ id }).deleteFirst();
      if (!deleted) throw new Error('Record not found');
      await syncBenchState(tx, assignment.developerId);
      await writeAudit(tx, actor, {
        action: 'delete',
        entityType: 'assignment',
        entityId: id,
        before: assignment,
        requestId,
      });
    });
    return { deleted: true, id };
  }

  private async ensureRelations(developerId: string, clientId: string) {
    const db = await models();
    const [developer, client] = await Promise.all([
      db.Developer.whereUnique({ id: developerId }).select('id').first(),
      db.Client.whereUnique({ id: clientId }).select('id').first(),
    ]);
    if (!developer) throw new BadRequestException(`Developer "${developerId}" does not exist.`);
    if (!client) throw new BadRequestException(`Client "${clientId}" does not exist.`);
  }

  private async ensureNoCurrentAssignment(tx, developerId: string) {
    await this.ensureNoOverlappingAssignment(tx, developerId, startOfToday(), null, undefined);
  }

  private async ensureNoOverlappingAssignment(
    tx,
    developerId: string,
    startDate: Date,
    endDate: Date | null,
    excludeId?: string,
  ): Promise<void> {
    const today = startOfToday();
    let overlapping = tx.Assignment.where({ developerId }).where((row) =>
      and(
        row.status.in([...OCCUPIED_ASSIGNMENT_STATUSES]),
        row.startDate.lte(endDate ?? startDate),
        or(row.endDate.isNull(), row.endDate.gte(startDate)),
      ),
    );
    if (excludeId) overlapping = overlapping.where((row) => row.id.neq(excludeId));
    const existing = await overlapping.select('id').first();

    // Future assignments may be planned, but the current staffing state must
    // never contain two occupied assignments at once.
    if (existing && startDate <= today && (endDate === null || endDate >= today)) {
      throw new BadRequestException('Developer already has an overlapping active assignment.');
    }
  }
}
