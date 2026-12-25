import { Injectable, NotFoundException } from '@nestjs/common';
import { contains, models, or, rowCount, withTransaction } from '@workspace/db';
import type { z } from 'zod';
import { type AuditActor, writeAudit } from '../audit/audit';
import { syncBenchState } from '../domain/bench-state';
import { occupiedAssignment, startOfToday } from '../domain/staffing';
import { contractInclude, toContract } from './contracts.mapper';
import { emptyToNull, rethrowPrismaError } from './management.http';
import type {
  clientCreateSchema,
  clientListQuerySchema,
  clientUpdateSchema,
} from './management.schemas';

type ClientListQuery = z.infer<typeof clientListQuerySchema>;
type ClientCreateInput = z.infer<typeof clientCreateSchema>;
type ClientUpdateInput = z.infer<typeof clientUpdateSchema>;

function withClientDetail(clients) {
  return clients
    .include('contacts', (contacts) => contacts.orderBy((row) => row.name.asc()))
    .include('assignments', (assignments) =>
      assignments
        .include('developer', (developer) => developer.select('id', 'name', 'role', 'seniority'))
        .include('client', (client) => client.select('id', 'name'))
        .orderBy((row) => row.startDate.desc()),
    )
    .include('contracts', (contracts) =>
      contractInclude(contracts).orderBy((row) => row.startDate.desc()),
    );
}

@Injectable()
export class ClientsService {
  async list(query: ClientListQuery) {
    const today = startOfToday();
    const db = await models();
    let filtered = db.Client;

    if (query.search) {
      const search = query.search;
      filtered = filtered.where((row) =>
        or(contains(row.name, search) as any, contains(row.industry, search) as any),
      );
    }
    if (query.industry) {
      const industry = query.industry;
      filtered = filtered.where((row) => contains(row.industry, industry));
    }

    const [total, clients] = await Promise.all([
      rowCount(filtered),
      filtered
        .include('contacts', (rows) => rows.count())
        .include('contracts', (rows) => rows.count())
        // The list needs both the assignment total and the occupied rows used
        // to count distinct active developers. combine keeps them one query.
        .include('assignments', (rows) =>
          rows.combine({
            count: rows.count(),
            active: rows.where((row) => occupiedAssignment(row, today)).select('developerId'),
          }),
        )
        .orderBy((row) => row.name.asc())
        .offset(query.offset)
        .limit(query.limit)
        .all(),
    ]);

    return {
      total,
      limit: query.limit,
      offset: query.offset,
      items: clients.map((client) => ({
        id: client.id,
        name: client.name,
        industry: client.industry,
        logoUrl: client.logoUrl,
        contactCount: Number(client.contacts),
        contractCount: Number(client.contracts),
        assignmentCount: Number(client.assignments.count),
        activeDeveloperCount: new Set(client.assignments.active.map((row) => row.developerId)).size,
        createdAt: client.createdAt,
        updatedAt: client.updatedAt,
      })),
    };
  }

  async get(id: string): Promise<unknown> {
    const db = await models();
    const client = await withClientDetail(db.Client.whereUnique({ id })).first();
    if (!client) throw new NotFoundException(`Client "${id}" was not found.`);
    return {
      ...client,
      contracts: client.contracts.map(toContract),
    };
  }

  async create(input: ClientCreateInput, actor: AuditActor, requestId?: string): Promise<unknown> {
    try {
      const created = await withTransaction(async (tx) => {
        const contactData = input.contacts.map((contact) => ({
          name: contact.name,
          role: contact.role,
          email: contact.email,
          phone: emptyToNull(contact.phone),
        }));
        const client = await tx.Client.create({
          name: input.name,
          industry: input.industry,
          logoUrl: emptyToNull(input.logoUrl),
          ...(contactData.length > 0
            ? { contacts: (contacts) => contacts.create(contactData) }
            : {}),
        });
        await writeAudit(tx, actor, {
          action: 'create',
          entityType: 'client',
          entityId: client.id,
          after: { ...client, contacts: input.contacts },
          requestId,
        });
        return client;
      });
      return this.get(created.id);
    } catch (error) {
      rethrowPrismaError(error, 'Client');
    }
  }

  async update(
    id: string,
    input: ClientUpdateInput,
    actor: AuditActor,
    requestId?: string,
  ): Promise<unknown> {
    const db = await models();
    const existing = await db.Client.whereUnique({ id }).include('contacts').first();
    if (!existing) throw new NotFoundException(`Client "${id}" was not found.`);
    const data: Record<string, unknown> = {};

    if (input.name !== undefined) data.name = input.name;
    if (input.industry !== undefined) data.industry = input.industry;
    if (input.logoUrl !== undefined) data.logoUrl = emptyToNull(input.logoUrl);

    try {
      await withTransaction(async (tx) => {
        if (Object.keys(data).length > 0) {
          const updated = await tx.Client.where({ id }).updateFirst(data);
          if (!updated) throw new Error('Record not found');
        }
        if (input.contacts !== undefined) {
          await tx.Contact.where({ clientId: id }).deleteAll();
          if (input.contacts.length > 0) {
            await tx.Contact.createAll(
              input.contacts.map((contact) => ({
                clientId: id,
                name: contact.name,
                role: contact.role,
                email: contact.email,
                phone: emptyToNull(contact.phone),
              })),
            );
          }
        }
        await writeAudit(tx, actor, {
          action: 'update',
          entityType: 'client',
          entityId: id,
          before: existing,
          after: {
            ...existing,
            ...input,
            contacts: input.contacts ?? existing.contacts,
          },
          requestId,
        });
      });
    } catch (error) {
      rethrowPrismaError(error, 'Client');
    }

    return this.get(id);
  }

  async remove(id: string, actor: AuditActor, requestId?: string) {
    const db = await models();
    const existing = await db.Client.whereUnique({ id }).include('contacts').first();
    if (!existing) throw new NotFoundException(`Client "${id}" was not found.`);

    // Deleting a client cascades to its assignments, so the affected
    // developers need their bench state reconciled.
    const affectedDevelopers = await db.Assignment.where({ clientId: id })
      .select('developerId')
      .all();

    const affectedDeveloperIds = new Set<string>(
      affectedDevelopers.map((assignment) => String(assignment.developerId)),
    );

    await withTransaction(async (tx) => {
      const deleted = await tx.Client.where({ id }).deleteFirst();
      if (!deleted) throw new Error('Record not found');
      for (const developerId of affectedDeveloperIds) {
        await syncBenchState(tx, developerId);
      }
      await writeAudit(tx, actor, {
        action: 'delete',
        entityType: 'client',
        entityId: id,
        before: existing,
        requestId,
      });
    });

    return { deleted: true, id };
  }
}
