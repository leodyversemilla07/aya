import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, contains, models, or, rowCount, withTransaction } from '@workspace/db';
import type { z } from 'zod';
import { type AuditActor, writeAudit } from '../audit/audit';
import { isCurrentlyAssigned, syncBenchState } from '../domain/bench-state';
import { isOccupiedAssignment, occupiedAssignment, startOfToday } from '../domain/staffing';
import { contractInclude, toContract } from './contracts.mapper';
import { emptyToNull, rethrowPrismaError } from './management.http';
import type {
  developerCreateSchema,
  developerListQuerySchema,
  developerUpdateSchema,
} from './management.schemas';

type DeveloperListQuery = z.infer<typeof developerListQuerySchema>;
type DeveloperCreateInput = z.infer<typeof developerCreateSchema>;
type DeveloperUpdateInput = z.infer<typeof developerUpdateSchema>;

function withDeveloperDetail(developers) {
  return developers
    .include('skills', (skills) => skills.orderBy((row) => row.name.asc()))
    .include('assignments', (assignments) =>
      assignments
        .include('client', (client) => client.select('id', 'name'))
        .include('developer', (developer) => developer.select('id', 'name'))
        .orderBy((row) => row.startDate.desc()),
    )
    .include('contracts', (contracts) =>
      contractInclude(contracts).orderBy((row) => row.startDate.desc()),
    )
    .include('performance', (performance) =>
      performance.orderBy([(row) => row.period.desc(), (row) => row.createdAt.desc()]),
    );
}

@Injectable()
export class DevelopersService {
  async list(query: DeveloperListQuery) {
    const today = startOfToday();
    const db = await models();
    let filtered = db.Developer;

    if (query.search) {
      const search = query.search;
      filtered = filtered.where((row) =>
        or(
          contains(row.name, search) as any,
          contains(row.email, search) as any,
          contains(row.role, search) as any,
        ),
      );
    }
    if (query.seniority) filtered = filtered.where({ seniority: query.seniority });
    if (query.skill) {
      const skill = query.skill;
      filtered = filtered.where((row) =>
        row.skills.some((skillRow) => contains(skillRow.name, skill)),
      );
    }
    if (query.clientId) {
      const clientId = query.clientId;
      filtered = filtered.where((row) =>
        row.assignments.some((assignment) =>
          and(occupiedAssignment(assignment, today), assignment.clientId.eq(clientId)),
        ),
      );
    }
    if (query.onBench === true) {
      filtered = filtered.where((row) =>
        row.assignments.none((assignment) => occupiedAssignment(assignment, today)),
      );
    } else if (query.onBench === false) {
      filtered = filtered.where((row) =>
        row.assignments.some((assignment) => occupiedAssignment(assignment, today)),
      );
    }

    const [total, developers] = await Promise.all([
      rowCount(filtered),
      filtered
        .include('skills', (skills) => skills.orderBy((row) => row.name.asc()))
        .include('assignments', (rows) =>
          rows
            .where((row) => occupiedAssignment(row, today))
            .include('client', (client) => client.select('id', 'name'))
            .orderBy((row) => row.startDate.desc())
            .limit(1),
        )
        .include('contracts', (rows) => rows.count())
        .orderBy((row) => row.name.asc())
        .offset(query.offset)
        .limit(query.limit)
        .all(),
    ]);

    return {
      total,
      limit: query.limit,
      offset: query.offset,
      items: developers.map((developer) => {
        const assignment = developer.assignments[0];
        return {
          id: developer.id,
          name: developer.name,
          email: developer.email,
          role: developer.role,
          seniority: developer.seniority,
          avatarUrl: developer.avatarUrl,
          benchSince: developer.benchSince,
          skills: developer.skills.map((skill) => ({
            id: skill.id,
            name: skill.name,
            level: skill.level,
            yearsExp: skill.yearsExp,
          })),
          currentAssignment: assignment
            ? {
                id: assignment.id,
                projectName: assignment.projectName,
                clientId: assignment.client.id,
                clientName: assignment.client.name,
                endDate: assignment.endDate,
              }
            : null,
          onBench: !assignment,
          contractCount: Number(developer.contracts),
          createdAt: developer.createdAt,
          updatedAt: developer.updatedAt,
        };
      }),
    };
  }

  async get(id: string): Promise<unknown> {
    const db = await models();
    const developer = await withDeveloperDetail(db.Developer.whereUnique({ id })).first();
    if (!developer) throw new NotFoundException(`Developer "${id}" was not found.`);

    const today = startOfToday();
    const currentAssignment =
      developer.assignments.find((assignment) => isOccupiedAssignment(assignment, today)) ?? null;

    return {
      ...developer,
      contracts: developer.contracts.map(toContract),
      onBench: currentAssignment === null,
      currentAssignment: currentAssignment
        ? {
            id: currentAssignment.id,
            projectName: currentAssignment.projectName,
            clientId: currentAssignment.client.id,
            clientName: currentAssignment.client.name,
            endDate: currentAssignment.endDate,
          }
        : null,
    };
  }

  async create(
    input: DeveloperCreateInput,
    actor: AuditActor,
    requestId?: string,
  ): Promise<unknown> {
    try {
      const created = await withTransaction(async (tx) => {
        const skillData = input.skills.map((skill) => ({
          name: skill.name,
          level: skill.level,
          yearsExp: skill.yearsExp,
        }));
        const developer = await tx.Developer.create({
          name: input.name,
          email: input.email,
          role: input.role,
          seniority: input.seniority,
          avatarUrl: emptyToNull(input.avatarUrl),
          // A new developer has no assignment, so their bench period starts now
          // unless an earlier start date is supplied.
          benchSince: input.benchSince ?? startOfToday(),
          ...(skillData.length > 0 ? { skills: (skills) => skills.create(skillData) } : {}),
        });
        await writeAudit(tx, actor, {
          action: 'create',
          entityType: 'developer',
          entityId: developer.id,
          after: { ...developer, skills: input.skills },
          requestId,
        });
        return developer;
      });
      return this.get(created.id);
    } catch (error) {
      rethrowPrismaError(error, 'Developer');
    }
  }

  async update(
    id: string,
    input: DeveloperUpdateInput,
    actor: AuditActor,
    requestId?: string,
  ): Promise<unknown> {
    const db = await models();
    const existing = await db.Developer.whereUnique({ id }).include('skills').first();
    if (!existing) throw new NotFoundException(`Developer "${id}" was not found.`);
    const data: Record<string, unknown> = {};

    if (input.name !== undefined) data.name = input.name;
    if (input.email !== undefined) data.email = input.email;
    if (input.role !== undefined) data.role = input.role;
    if (input.seniority !== undefined) data.seniority = input.seniority;
    if (input.avatarUrl !== undefined) data.avatarUrl = emptyToNull(input.avatarUrl);
    if (input.benchSince !== undefined) {
      if (input.benchSince !== null && (await isCurrentlyAssigned(db, id))) {
        throw new BadRequestException(
          'benchSince cannot be set while the developer holds an active assignment.',
        );
      }
      data.benchSince = input.benchSince;
    }

    try {
      await withTransaction(async (tx) => {
        if (Object.keys(data).length > 0) {
          const updated = await tx.Developer.where({ id }).updateFirst(data);
          if (!updated) throw new Error('Record not found');
        }
        if (input.skills !== undefined) {
          await tx.Skill.where({ developerId: id }).deleteAll();
          if (input.skills.length > 0) {
            await tx.Skill.createAll(
              input.skills.map((skill) => ({
                developerId: id,
                name: skill.name,
                level: skill.level,
                yearsExp: skill.yearsExp,
              })),
            );
          }
        }
        // Keep the bench period aligned with the developer's staffing state.
        await syncBenchState(tx, id);
        await writeAudit(tx, actor, {
          action: 'update',
          entityType: 'developer',
          entityId: id,
          before: existing,
          after: {
            ...existing,
            ...input,
            skills: input.skills ?? existing.skills,
          },
          requestId,
        });
      });
    } catch (error) {
      rethrowPrismaError(error, 'Developer');
    }

    return this.get(id);
  }

  async remove(id: string, actor: AuditActor, requestId?: string) {
    const db = await models();
    const existing = await db.Developer.whereUnique({ id }).include('skills').first();
    if (!existing) throw new NotFoundException(`Developer "${id}" was not found.`);
    await withTransaction(async (tx) => {
      const deleted = await tx.Developer.where({ id }).deleteFirst();
      if (!deleted) throw new Error('Record not found');
      await writeAudit(tx, actor, {
        action: 'delete',
        entityType: 'developer',
        entityId: id,
        before: existing,
        requestId,
      });
    });
    return { deleted: true, id };
  }
}
