import { createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { and, models, or, rowCount } from '@workspace/db';
import { getServerEnv } from '@workspace/env';
import type { AlertEventSnapshot } from './alert-scanner.service';

export interface DeliveryRunSummary {
  claimed: number;
  delivered: number;
  failed: number;
  skipped: number;
}

function retryDelayMs(attempt: number): number {
  return Math.min(5_000 * 2 ** Math.max(0, attempt - 1), 60 * 60_000);
}

function safeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, 1_000);
}

@Injectable()
export class WebhookDeliveryService {
  async processPending(limit = 25, now = new Date()): Promise<DeliveryRunSummary> {
    const env = getServerEnv();
    const summary: DeliveryRunSummary = { claimed: 0, delivered: 0, failed: 0, skipped: 0 };

    // Channel deliveries (escalations) carry their own destination and signing
    // secret, so the global webhook configuration is optional. Lifecycle
    // deliveries without a destination wait for the global webhook instead of
    // filling every batch.
    const globalConfigured = Boolean(env.ALERT_WEBHOOK_URL && env.ALERT_WEBHOOK_SECRET);
    if (
      !globalConfigured &&
      (await rowCount(
        (await models()).AlertDelivery.where((row: any) => row.destination.isNotNull()),
      )) === 0
    ) {
      return summary;
    }

    const staleBefore = new Date(now.getTime() - env.ALERT_WEBHOOK_TIMEOUT_MS * 2);
    const db = await models();
    let candidates = db.AlertDelivery.where((row: any) =>
      row.attemptCount.lt(env.ALERT_WEBHOOK_MAX_ATTEMPTS),
    );
    if (!globalConfigured) candidates = candidates.where((row: any) => row.destination.isNotNull());
    const due = await candidates
      .where((row: any) =>
        or(
          and(row.status.in(['pending', 'failed']), row.nextAttemptAt.lte(now)),
          and(row.status.eq('processing'), row.updatedAt.lte(staleBefore)),
        ),
      )
      .orderBy((row: any) => row.createdAt.asc())
      .orderBy((row: any) => row.id.asc())
      .limit(Math.max(1, Math.min(limit, 100)))
      .all();

    for (const candidate of due) {
      const destination = candidate.destination ?? env.ALERT_WEBHOOK_URL;
      if (!destination) {
        summary.skipped++;
        continue;
      }
      const db = await models();
      const claimed = await db.AlertDelivery.where({ id: candidate.id })
        .where((row: any) => row.attemptCount.lt(env.ALERT_WEBHOOK_MAX_ATTEMPTS))
        .where((row: any) =>
          or(
            and(row.status.in(['pending', 'failed']), row.nextAttemptAt.lte(now)),
            and(row.status.eq('processing'), row.updatedAt.lte(staleBefore)),
          ),
        )
        .updateAndCount((row: any, tools: any) => ({
          status: 'processing',
          destination,
          attemptCount: tools.fns.raw`${row.attemptCount} + ${1}`.returns({
            codecId: row.attemptCount.returnType.codecId,
          }),
          updatedAt: now,
        }));

      if (claimed !== 1) {
        summary.skipped++;
        continue;
      }

      summary.claimed++;
      const delivery = await db.AlertDelivery.whereUnique({ id: candidate.id })
        .include('alert')
        .first();
      if (!delivery) {
        summary.skipped++;
        continue;
      }

      const body = JSON.stringify({
        id: delivery.id,
        event: delivery.event,
        occurredAt: delivery.createdAt.toISOString(),
        alert: this.parseSnapshot(delivery.snapshot, delivery.alert),
      });
      const signingSecret = delivery.secret ?? env.ALERT_WEBHOOK_SECRET;
      const signature = signingSecret
        ? createHmac('sha256', signingSecret).update(body).digest('hex')
        : null;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), env.ALERT_WEBHOOK_TIMEOUT_MS);
      let responseStatus: number | undefined;

      try {
        const response = await fetch(destination, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': 'aya-alert-worker/1.0',
            'x-aya-delivery-id': delivery.id,
            'x-aya-event': delivery.event,
            ...(signature ? { 'x-aya-signature': `sha256=${signature}` } : {}),
          },
          body,
          signal: controller.signal,
        });

        responseStatus = response.status;
        if (!response.ok) {
          throw new Error(`Webhook responded with HTTP ${response.status}`);
        }

        await db.AlertDelivery.where({ id: delivery.id }).updateFirst({
          status: 'succeeded',
          responseStatus: response.status,
          deliveredAt: new Date(),
          lastError: null,
        });
        summary.delivered++;
      } catch (error) {
        const attemptCount = delivery.attemptCount;
        await db.AlertDelivery.where({ id: delivery.id }).updateFirst({
          status: 'failed',
          responseStatus,
          lastError: safeErrorMessage(error),
          nextAttemptAt: new Date(now.getTime() + retryDelayMs(attemptCount)),
        });
        summary.failed++;
      } finally {
        clearTimeout(timeout);
      }
    }

    return summary;
  }

  private parseSnapshot(
    value: string,
    fallback: {
      id: string;
      fingerprint: string;
      type: string;
      severity: string;
      status: string;
      entityType: string;
      entityId: string;
      message: string;
      data: string;
      firstSeenAt: Date;
      lastSeenAt: Date;
      resolvedAt: Date | null;
      lastEventAt: Date | null;
    },
  ): AlertEventSnapshot {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as AlertEventSnapshot;
      }
    } catch {
      // Fall through to the current alert state for legacy or malformed rows.
    }

    return {
      id: fallback.id,
      fingerprint: fallback.fingerprint,
      type: fallback.type,
      severity: fallback.severity,
      status: fallback.status,
      entityType: fallback.entityType,
      entityId: fallback.entityId,
      message: fallback.message,
      data: this.parseData(fallback.data),
      firstSeenAt: fallback.firstSeenAt.toISOString(),
      lastSeenAt: fallback.lastSeenAt.toISOString(),
      resolvedAt: fallback.resolvedAt?.toISOString() ?? null,
      lastEventAt: fallback.lastEventAt?.toISOString() ?? null,
    };
  }

  private parseData(value: string): Record<string, unknown> {
    try {
      const parsed = JSON.parse(value) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
}
