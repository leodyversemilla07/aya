import { Injectable } from '@nestjs/common';
import { isUniqueConflict, models, withTransaction } from '@workspace/db';
import { getServerEnv } from '@workspace/env';

export interface ChatQuotaSnapshot {
  enabled: boolean;
  limit: number;
  used: number;
  remaining: number;
  resetsAt: Date;
}

export interface ChatQuotaResult {
  allowed: boolean;
  snapshot: ChatQuotaSnapshot;
}

export interface QuotaReservation {
  subject: string;
  day: string;
}

export function quotaSubjectFor(request: { auth?: { user?: { id?: string } } | null }): string {
  const userId = request.auth?.user?.id;
  return userId ? `user:${userId}` : 'api-key';
}

function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function nextUtcMidnight(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

/**
 * Durable per-subject daily chat quota. Usage is stored in the database so
 * limits survive restarts and apply across every API replica.
 */
@Injectable()
export class ChatQuotaService {
  private readonly limit = getServerEnv().CHAT_DAILY_QUOTA;

  async consume(subject: string, now = new Date()): Promise<ChatQuotaResult> {
    const resetsAt = nextUtcMidnight(now);

    if (this.limit <= 0) {
      return {
        allowed: true,
        snapshot: { enabled: false, limit: 0, used: 0, remaining: 0, resetsAt },
      };
    }

    const day = utcDay(now);
    const record = await reserveChatUsage(subject, day);

    if (record.count > this.limit) {
      // Keep the stored counter bounded when callers keep retrying.
      const usage = await models();
      await usage.ChatUsage.where({ subject, day })
        .where((row: { count: { gt: (value: number) => unknown } }) => row.count.gt(this.limit))
        .updateAll({ count: this.limit });

      return {
        allowed: false,
        snapshot: {
          enabled: true,
          limit: this.limit,
          used: this.limit,
          remaining: 0,
          resetsAt,
        },
      };
    }

    return {
      allowed: true,
      snapshot: {
        enabled: true,
        limit: this.limit,
        used: record.count,
        remaining: this.limit - record.count,
        resetsAt,
      },
    };
  }

  async refund(reservation: QuotaReservation): Promise<void> {
    if (this.limit <= 0) return;
    await withTransaction(async (tx) => {
      const record = await tx.ChatUsage.where({
        subject: reservation.subject,
        day: reservation.day,
      }).first();
      if (!record) return;
      if (record.count <= 1) {
        await tx.ChatUsage.where({ id: record.id }).deleteFirst();
        return;
      }
      await tx.ChatUsage.where({ id: record.id }).updateFirst(
        (row: CountField, tools: SqlTools) => ({
          count: decrement(row, tools),
        }),
      );
    });
  }
}

type CountField = { count: { returnType: { codecId: string } } };
type SqlTools = {
  fns: {
    raw: (
      strings: TemplateStringsArray,
      ...values: unknown[]
    ) => { returns: (spec: { codecId: string }) => unknown };
  };
};

function increment(row: CountField, tools: SqlTools) {
  return tools.fns.raw`${row.count} + ${1}`.returns({ codecId: row.count.returnType.codecId });
}

function decrement(row: CountField, tools: SqlTools) {
  return tools.fns.raw`${row.count} - ${1}`.returns({ codecId: row.count.returnType.codecId });
}

/** Insert the day's row, or add 1 in the same UPDATE if it already exists. */
async function reserveChatUsage(subject: string, day: string) {
  const usage = await models();
  for (let attempt = 0; attempt < 5; attempt++) {
    const updated = await usage.ChatUsage.where({ subject, day }).updateFirst(
      (row: CountField, tools: SqlTools) => ({
        count: increment(row, tools),
      }),
    );
    if (updated) return updated;
    try {
      return await usage.ChatUsage.create({ subject, day, count: 1 });
    } catch (error) {
      if (!isUniqueConflict(error) || attempt === 4) throw error;
    }
  }
  throw new Error('Could not reserve chat usage.');
}
