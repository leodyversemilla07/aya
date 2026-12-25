import { BadRequestException, Injectable } from '@nestjs/common';
import { type EscalationPolicy, models, withTransaction } from '@workspace/db';
import { type AuditActor, writeAudit } from '../audit/audit';
import { parseOrThrow } from '../management/management.http';
import {
  type EscalationChannelCreateInput,
  type EscalationChannelUpdateInput,
  type EscalationPolicyCreateInput,
  type EscalationPolicyUpdateInput,
  escalationChannelCreateSchema,
  escalationChannelUpdateSchema,
  escalationPolicyCreateSchema,
  escalationPolicyUpdateSchema,
} from './escalation.schemas';

export interface MaskedEscalationChannel {
  id: string;
  name: string;
  webhookUrl: string;
  webhookSecretConfigured: boolean;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface EscalationPolicyView {
  id: string;
  name: string;
  alertType: string;
  minSeverity: string;
  escalateAfterMinutes: number;
  repeatMinutes: number;
  enabled: boolean;
  channels: Array<{ id: string; name: string }>;
  createdAt: Date;
  updatedAt: Date;
}

function maskChannel(channel: {
  id: string;
  name: string;
  webhookUrl: string;
  webhookSecret: string | null;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}): MaskedEscalationChannel {
  return {
    id: channel.id,
    name: channel.name,
    webhookUrl: channel.webhookUrl,
    webhookSecretConfigured: Boolean(channel.webhookSecret),
    enabled: channel.enabled,
    createdAt: channel.createdAt,
    updatedAt: channel.updatedAt,
  };
}

function policyView(policy: EscalationPolicy): EscalationPolicyView {
  return {
    id: policy.id,
    name: policy.name,
    alertType: policy.alertType,
    minSeverity: policy.minSeverity,
    escalateAfterMinutes: policy.escalateAfterMinutes,
    repeatMinutes: policy.repeatMinutes,
    enabled: policy.enabled,
    channels: policy.targets
      .map((target) => ({ id: target.channel.id, name: target.channel.name }))
      .sort((left, right) => left.name.localeCompare(right.name)),
    createdAt: policy.createdAt,
    updatedAt: policy.updatedAt,
  };
}

function withPolicyChannels(policies) {
  return policies.include('targets', (targets) => targets.include('channel'));
}

async function resolveChannels(channelIds: string[]): Promise<string[]> {
  const unique = [...new Set(channelIds)];
  if (unique.length === 0) return [];
  const db = await models();
  const channels = await db.EscalationChannel.where((row) => row.id.in(unique))
    .select('id')
    .all();
  if (channels.length !== unique.length) {
    throw new BadRequestException('One or more channels do not exist.');
  }
  return unique;
}

@Injectable()
export class EscalationAdminService {
  async listChannels(): Promise<MaskedEscalationChannel[]> {
    const db = await models();
    const channels = await db.EscalationChannel.orderBy([
      (row) => row.name.asc(),
      (row) => row.id.asc(),
    ]).all();
    return channels.map(maskChannel);
  }

  async createChannel(input: unknown, actor: AuditActor, requestId?: string) {
    const data = parseOrThrow(escalationChannelCreateSchema, input) as EscalationChannelCreateInput;
    const db = await models();
    const duplicate = await db.EscalationChannel.whereUnique({ name: data.name }).first();
    if (duplicate) {
      throw new BadRequestException('A channel with that name already exists.');
    }

    return withTransaction(async (tx) => {
      const channel = await tx.EscalationChannel.create({
        name: data.name,
        webhookUrl: data.webhookUrl,
        webhookSecret: data.webhookSecret ?? null,
      });
      await writeAudit(tx, actor, {
        action: 'create',
        entityType: 'escalation-channel',
        entityId: channel.id,
        after: maskChannel(channel),
        requestId,
      });
      return maskChannel(channel);
    });
  }

  async updateChannel(id: string, input: unknown, actor: AuditActor, requestId?: string) {
    const data = parseOrThrow(escalationChannelUpdateSchema, input) as EscalationChannelUpdateInput;
    const db = await models();
    const existing = await db.EscalationChannel.whereUnique({ id }).first();
    if (!existing) {
      throw new BadRequestException('Channel not found.');
    }
    if (data.name && data.name !== existing.name) {
      const duplicate = await db.EscalationChannel.whereUnique({ name: data.name }).first();
      if (duplicate) {
        throw new BadRequestException('A channel with that name already exists.');
      }
    }

    const changes: Record<string, unknown> = {};
    if (data.name !== undefined) changes.name = data.name;
    if (data.webhookUrl !== undefined) changes.webhookUrl = data.webhookUrl;
    if (data.webhookSecret !== undefined) changes.webhookSecret = data.webhookSecret ?? null;
    if (data.enabled !== undefined) changes.enabled = data.enabled;
    if (Object.keys(changes).length === 0) changes.updatedAt = new Date();

    return withTransaction(async (tx) => {
      const channel = await tx.EscalationChannel.where({ id }).updateFirst(changes);
      if (!channel) throw new BadRequestException('Channel not found.');
      await writeAudit(tx, actor, {
        action: 'update',
        entityType: 'escalation-channel',
        entityId: channel.id,
        before: maskChannel(existing),
        after: maskChannel(channel),
        requestId,
      });
      return maskChannel(channel);
    });
  }

  async deleteChannel(id: string, actor: AuditActor, requestId?: string) {
    const db = await models();
    const existing = await db.EscalationChannel.whereUnique({ id }).first();
    if (!existing) {
      throw new BadRequestException('Channel not found.');
    }
    await withTransaction(async (tx) => {
      const deleted = await tx.EscalationChannel.where({ id }).deleteFirst();
      if (!deleted) throw new BadRequestException('Channel not found.');
      await writeAudit(tx, actor, {
        action: 'delete',
        entityType: 'escalation-channel',
        entityId: id,
        before: maskChannel(existing),
        requestId,
      });
    });
    return { deleted: true, id };
  }

  async listPolicies(): Promise<EscalationPolicyView[]> {
    const db = await models();
    const policies = await withPolicyChannels(db.EscalationPolicy)
      .orderBy([(row) => row.name.asc(), (row) => row.id.asc()])
      .all();
    return policies.map(policyView);
  }

  async createPolicy(input: unknown, actor: AuditActor, requestId?: string) {
    const data = parseOrThrow(escalationPolicyCreateSchema, input) as EscalationPolicyCreateInput;
    const db = await models();
    const duplicate = await db.EscalationPolicy.whereUnique({ name: data.name }).first();
    if (duplicate) {
      throw new BadRequestException('A policy with that name already exists.');
    }
    const channelIds = await resolveChannels(data.channelIds);

    return withTransaction(async (tx) => {
      const created = await tx.EscalationPolicy.create({
        name: data.name,
        alertType: data.alertType,
        minSeverity: data.minSeverity,
        escalateAfterMinutes: data.escalateAfterMinutes,
        repeatMinutes: data.repeatMinutes,
        enabled: data.enabled,
        ...(channelIds.length > 0
          ? {
              targets: (targets) => targets.create(channelIds.map((channelId) => ({ channelId }))),
            }
          : {}),
      });
      const policy = await withPolicyChannels(
        tx.EscalationPolicy.whereUnique({ id: created.id }),
      ).first();
      if (!policy) throw new Error('Record not found');
      await writeAudit(tx, actor, {
        action: 'create',
        entityType: 'escalation-policy',
        entityId: policy.id,
        after: policyView(policy),
        requestId,
      });
      return policyView(policy);
    });
  }

  async updatePolicy(id: string, input: unknown, actor: AuditActor, requestId?: string) {
    const data = parseOrThrow(escalationPolicyUpdateSchema, input) as EscalationPolicyUpdateInput;
    const db = await models();
    const existing = await withPolicyChannels(db.EscalationPolicy.whereUnique({ id })).first();
    if (!existing) {
      throw new BadRequestException('Policy not found.');
    }
    if (data.name && data.name !== existing.name) {
      const duplicate = await db.EscalationPolicy.whereUnique({ name: data.name }).first();
      if (duplicate) {
        throw new BadRequestException('A policy with that name already exists.');
      }
    }
    const channelIds = data.channelIds
      ? await resolveChannels(data.channelIds)
      : existing.targets.map((target) => target.channelId).sort();

    const changes: Record<string, unknown> = { updatedAt: new Date() };
    if (data.name !== undefined) changes.name = data.name;
    if (data.alertType !== undefined) changes.alertType = data.alertType;
    if (data.minSeverity !== undefined) changes.minSeverity = data.minSeverity;
    if (data.escalateAfterMinutes !== undefined) {
      changes.escalateAfterMinutes = data.escalateAfterMinutes;
    }
    if (data.repeatMinutes !== undefined) changes.repeatMinutes = data.repeatMinutes;
    if (data.enabled !== undefined) changes.enabled = data.enabled;
    if (channelIds.length > 0) {
      changes.targets = (targets) => targets.create(channelIds.map((channelId) => ({ channelId })));
    }

    return withTransaction(async (tx) => {
      await tx.EscalationPolicyTarget.where({ policyId: id }).deleteAll();
      const updated = await tx.EscalationPolicy.where({ id }).updateFirst(changes);
      if (!updated) throw new BadRequestException('Policy not found.');
      const policy = await withPolicyChannels(tx.EscalationPolicy.whereUnique({ id })).first();
      if (!policy) throw new Error('Record not found');
      await writeAudit(tx, actor, {
        action: 'update',
        entityType: 'escalation-policy',
        entityId: id,
        before: policyView(existing),
        after: policyView(policy),
        requestId,
      });
      return policyView(policy);
    });
  }

  async deletePolicy(id: string, actor: AuditActor, requestId?: string) {
    const db = await models();
    const existing = await withPolicyChannels(db.EscalationPolicy.whereUnique({ id })).first();
    if (!existing) {
      throw new BadRequestException('Policy not found.');
    }
    await withTransaction(async (tx) => {
      const deleted = await tx.EscalationPolicy.where({ id }).deleteFirst();
      if (!deleted) throw new BadRequestException('Policy not found.');
      await writeAudit(tx, actor, {
        action: 'delete',
        entityType: 'escalation-policy',
        entityId: id,
        before: policyView(existing),
        requestId,
      });
    });
    return { deleted: true, id };
  }
}
