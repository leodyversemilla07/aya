import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { decimalValue, models, rowCount, withTransaction } from '@workspace/db';
import type { z } from 'zod';
import { type AuditActor, writeAudit } from '../audit/audit';
import { addDays, startOfToday } from '../domain/staffing';
import { contractInclude, toContract } from './contracts.mapper';
import { rethrowPrismaError } from './management.http';
import type {
  contractCreateSchema,
  contractListQuerySchema,
  contractUpdateSchema,
} from './management.schemas';

type ContractListQuery = z.infer<typeof contractListQuerySchema>;
type ContractCreateInput = z.infer<typeof contractCreateSchema>;
type ContractUpdateInput = z.infer<typeof contractUpdateSchema>;

@Injectable()
export class ContractsService {
  async list(query: ContractListQuery) {
    const today = startOfToday();
    const db = await models();
    let filtered = db.Contract;

    if (query.status) filtered = filtered.where({ status: query.status });
    if (query.clientId) filtered = filtered.where({ clientId: query.clientId });
    if (query.developerId) filtered = filtered.where({ developerId: query.developerId });
    if (query.expiringWithin !== undefined) {
      // Contracts that have not started yet are not expiring, so the window
      // only covers contracts that are already running.
      if (query.status === undefined) {
        filtered = filtered.where((row) => row.status.in(['active', 'renewing']));
      }
      const until = addDays(today, query.expiringWithin);
      filtered = filtered
        .where((row) => row.startDate.lte(today))
        .where((row) => row.endDate.gte(today))
        .where((row) => row.endDate.lte(until));
    }

    const [total, contracts] = await Promise.all([
      rowCount(filtered),
      contractInclude(filtered)
        .orderBy((row) => row.endDate.asc())
        .offset(query.offset)
        .limit(query.limit)
        .all(),
    ]);

    return {
      total,
      limit: query.limit,
      offset: query.offset,
      items: contracts.map(toContract),
    };
  }

  async get(id: string) {
    const db = await models();
    const contract = await contractInclude(db.Contract.whereUnique({ id })).first();
    if (!contract) throw new NotFoundException(`Contract "${id}" was not found.`);
    return toContract(contract);
  }

  async create(input: ContractCreateInput, actor: AuditActor, requestId?: string) {
    await this.ensureRelations(input.developerId, input.clientId);
    try {
      const contract = await withTransaction(async (tx) => {
        const created = await tx.Contract.create({
          developerId: input.developerId,
          clientId: input.clientId,
          startDate: input.startDate,
          endDate: input.endDate,
          billingRate: await decimalValue(input.billingRate),
          status: input.status,
        });
        const loaded = await contractInclude(tx.Contract.whereUnique({ id: created.id })).first();
        if (!loaded) throw new Error('Record not found');
        await writeAudit(tx, actor, {
          action: 'create',
          entityType: 'contract',
          entityId: created.id,
          after: loaded,
          requestId,
        });
        return loaded;
      });
      return toContract(contract);
    } catch (error) {
      rethrowPrismaError(error, 'Contract');
    }
  }

  async update(id: string, input: ContractUpdateInput, actor: AuditActor, requestId?: string) {
    const db = await models();
    const existing = await db.Contract.whereUnique({ id }).first();
    if (!existing) throw new NotFoundException(`Contract "${id}" was not found.`);

    if (input.developerId || input.clientId) {
      await this.ensureRelations(
        input.developerId ?? existing.developerId,
        input.clientId ?? existing.clientId,
      );
    }

    const startDate = input.startDate ?? existing.startDate;
    const endDate = input.endDate ?? existing.endDate;
    if (endDate < startDate) {
      throw new BadRequestException('endDate must be on or after startDate.');
    }

    const data: Record<string, unknown> = {};
    if (input.developerId !== undefined) data.developerId = input.developerId;
    if (input.clientId !== undefined) data.clientId = input.clientId;
    if (input.startDate !== undefined) data.startDate = input.startDate;
    if (input.endDate !== undefined) data.endDate = input.endDate;
    if (input.billingRate !== undefined) data.billingRate = await decimalValue(input.billingRate);
    if (input.status !== undefined) data.status = input.status;

    try {
      const contract = await withTransaction(async (tx) => {
        if (Object.keys(data).length > 0) {
          const updated = await tx.Contract.where({ id }).updateFirst(data);
          if (!updated) throw new Error('Record not found');
        }
        const loaded = await contractInclude(tx.Contract.whereUnique({ id })).first();
        if (!loaded) throw new Error('Record not found');
        await writeAudit(tx, actor, {
          action: 'update',
          entityType: 'contract',
          entityId: id,
          before: existing,
          after: { ...existing, ...input },
          requestId,
        });
        return loaded;
      });
      return toContract(contract);
    } catch (error) {
      rethrowPrismaError(error, 'Contract');
    }
  }

  async remove(id: string, actor: AuditActor, requestId?: string) {
    const db = await models();
    const contract = await db.Contract.whereUnique({ id }).first();
    if (!contract) throw new NotFoundException(`Contract "${id}" was not found.`);
    await withTransaction(async (tx) => {
      const deleted = await tx.Contract.where({ id }).deleteFirst();
      if (!deleted) throw new Error('Record not found');
      await writeAudit(tx, actor, {
        action: 'delete',
        entityType: 'contract',
        entityId: id,
        before: contract,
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
}
