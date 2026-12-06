import { BadRequestException, Injectable } from '@nestjs/common';
import { type Prisma, prisma } from '@workspace/db';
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

function policyView(
  policy: Prisma.EscalationPolicyGetPayload<{
    include: { targets: { include: { channel: true } } };
  }>,
): EscalationPolicyView {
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

async function resolveChannels(channelIds: string[]): Promise<string[]> {
  const unique = [...new Set(channelIds)];
  const channels = await prisma.escalationChannel.findMany({
    where: { id: { in: unique } },
    select: { id: true },
  });
  if (channels.length !== unique.length) {
    throw new BadRequestException('One or more channels do not exist.');
  }
  return unique;
}

@Injectable()
export class EscalationAdminService {
  async listChannels(): Promise<MaskedEscalationChannel[]> {
    const channels = await prisma.escalationChannel.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return channels.map(maskChannel);
  }

  async createChannel(input: unknown, actor: AuditActor, requestId?: string) {
    const data = parseOrThrow(escalationChannelCreateSchema, input) as EscalationChannelCreateInput;
    const duplicate = await prisma.escalationChannel.findUnique({ where: { name: data.name } });
    if (duplicate) {
      throw new BadRequestException('A channel with that name already exists.');
    }

    return prisma.$transaction(async (tx) => {
      const channel = await tx.escalationChannel.create({
        data: {
          name: data.name,
          webhookUrl: data.webhookUrl,
          webhookSecret: data.webhookSecret ?? null,
        },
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
    const existing = await prisma.escalationChannel.findUnique({ where: { id } });
    if (!existing) {
      throw new BadRequestException('Channel not found.');
    }
    if (data.name && data.name !== existing.name) {
      const duplicate = await prisma.escalationChannel.findUnique({ where: { name: data.name } });
      if (duplicate) {
        throw new BadRequestException('A channel with that name already exists.');
      }
    }

    return prisma.$transaction(async (tx) => {
      const channel = await tx.escalationChannel.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.webhookUrl !== undefined ? { webhookUrl: data.webhookUrl } : {}),
          ...(data.webhookSecret !== undefined
            ? { webhookSecret: data.webhookSecret ?? null }
            : {}),
          ...(data.enabled !== undefined ? { enabled: data.enabled } : {}),
        },
      });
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
    const existing = await prisma.escalationChannel.findUnique({ where: { id } });
    if (!existing) {
      throw new BadRequestException('Channel not found.');
    }
    await prisma.$transaction(async (tx) => {
      await tx.escalationChannel.delete({ where: { id } });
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
    const policies = await prisma.escalationPolicy.findMany({
      include: { targets: { include: { channel: true } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return policies.map(policyView);
  }

  async createPolicy(input: unknown, actor: AuditActor, requestId?: string) {
    const data = parseOrThrow(escalationPolicyCreateSchema, input) as EscalationPolicyCreateInput;
    const duplicate = await prisma.escalationPolicy.findUnique({ where: { name: data.name } });
    if (duplicate) {
      throw new BadRequestException('A policy with that name already exists.');
    }
    const channelIds = await resolveChannels(data.channelIds);

    return prisma.$transaction(async (tx) => {
      const policy = await tx.escalationPolicy.create({
        data: {
          name: data.name,
          alertType: data.alertType,
          minSeverity: data.minSeverity,
          escalateAfterMinutes: data.escalateAfterMinutes,
          repeatMinutes: data.repeatMinutes,
          enabled: data.enabled,
          targets: { create: channelIds.map((channelId) => ({ channelId })) },
        },
        include: { targets: { include: { channel: true } } },
      });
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
    const existing = await prisma.escalationPolicy.findUnique({
      where: { id },
      include: { targets: { include: { channel: true } } },
    });
    if (!existing) {
      throw new BadRequestException('Policy not found.');
    }
    if (data.name && data.name !== existing.name) {
      const duplicate = await prisma.escalationPolicy.findUnique({ where: { name: data.name } });
      if (duplicate) {
        throw new BadRequestException('A policy with that name already exists.');
      }
    }
    const channelIds = data.channelIds
      ? await resolveChannels(data.channelIds)
      : existing.targets.map((target) => target.channelId).sort();

    return prisma.$transaction(async (tx) => {
      await tx.escalationPolicyTarget.deleteMany({ where: { policyId: id } });
      const policy = await tx.escalationPolicy.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.alertType !== undefined ? { alertType: data.alertType } : {}),
          ...(data.minSeverity !== undefined ? { minSeverity: data.minSeverity } : {}),
          ...(data.escalateAfterMinutes !== undefined
            ? { escalateAfterMinutes: data.escalateAfterMinutes }
            : {}),
          ...(data.repeatMinutes !== undefined ? { repeatMinutes: data.repeatMinutes } : {}),
          ...(data.enabled !== undefined ? { enabled: data.enabled } : {}),
          targets: { create: channelIds.map((channelId) => ({ channelId })) },
        },
        include: { targets: { include: { channel: true } } },
      });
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
    const existing = await prisma.escalationPolicy.findUnique({
      where: { id },
      include: { targets: { include: { channel: true } } },
    });
    if (!existing) {
      throw new BadRequestException('Policy not found.');
    }
    await prisma.$transaction(async (tx) => {
      await tx.escalationPolicy.delete({ where: { id } });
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
