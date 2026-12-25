import { Injectable } from '@nestjs/common';
import { models, rowCount } from '@workspace/db';
import { z } from 'zod';
import { type alertDeliveryListQuerySchema, type alertListQuerySchema } from './alert.schemas';

type AlertListQuery = z.infer<typeof alertListQuerySchema>;
type AlertDeliveryListQuery = z.infer<typeof alertDeliveryListQuerySchema>;

@Injectable()
export class AlertService {
  async listAlerts(query: AlertListQuery) {
    const db = await models();
    let filtered = db.StaffingAlert;
    if (query.status !== 'all') filtered = filtered.where({ status: query.status });
    if (query.type !== 'all') filtered = filtered.where({ type: query.type });
    if (query.severity !== 'all') filtered = filtered.where({ severity: query.severity });

    const [alerts, total] = await Promise.all([
      filtered
        .orderBy([(row) => row.updatedAt.desc(), (row) => row.id.desc()])
        .offset(query.offset)
        .limit(query.limit)
        .all(),
      rowCount(filtered),
    ]);

    return {
      items: alerts.map((alert) => ({
        id: alert.id,
        fingerprint: alert.fingerprint,
        type: alert.type,
        severity: alert.severity,
        status: alert.status,
        entityType: alert.entityType,
        entityId: alert.entityId,
        message: alert.message,
        data: this.parseData(alert.data),
        firstSeenAt: alert.firstSeenAt,
        lastSeenAt: alert.lastSeenAt,
        resolvedAt: alert.resolvedAt,
        lastEventAt: alert.lastEventAt,
        createdAt: alert.createdAt,
        updatedAt: alert.updatedAt,
      })),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async listDeliveries(query: AlertDeliveryListQuery) {
    const db = await models();
    let filtered = db.AlertDelivery;
    if (query.status !== 'all') filtered = filtered.where({ status: query.status });
    if (query.event !== 'all') filtered = filtered.where({ event: query.event });

    const [deliveries, total] = await Promise.all([
      filtered
        .include('alert', (alert) =>
          alert.select(
            'id',
            'fingerprint',
            'type',
            'severity',
            'status',
            'entityType',
            'entityId',
            'message',
          ),
        )
        .orderBy([(row) => row.createdAt.desc(), (row) => row.id.desc()])
        .offset(query.offset)
        .limit(query.limit)
        .all(),
      rowCount(filtered),
    ]);

    return {
      items: deliveries.map((delivery) => ({
        id: delivery.id,
        alertId: delivery.alertId,
        event: delivery.event,
        snapshot: this.parseData(delivery.snapshot),
        status: delivery.status,
        destination: this.redactDestination(delivery.destination),
        attemptCount: delivery.attemptCount,
        nextAttemptAt: delivery.nextAttemptAt,
        lastError: delivery.lastError,
        responseStatus: delivery.responseStatus,
        deliveredAt: delivery.deliveredAt,
        createdAt: delivery.createdAt,
        updatedAt: delivery.updatedAt,
        alert: delivery.alert,
      })),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  private redactDestination(value: string | null): string | null {
    if (!value) return null;
    try {
      const url = new URL(value);
      return `${url.origin}${url.pathname}`;
    } catch {
      return '[configured]';
    }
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
