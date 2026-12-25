import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { models, rowCount, withTransaction } from '@workspace/db';
import type { z } from 'zod';
import type { AuthenticatedRequest } from '../auth/request';
import type { notificationListQuerySchema } from './notification.schemas';

type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;

@Injectable()
export class NotificationService {
  async list(userId: string, query: NotificationListQuery) {
    const db = await models();
    let filtered = db.Notification;
    if (query.unreadOnly) {
      filtered = filtered.where((row) => row.reads.none((read) => read.userId.eq(userId)));
    }

    const [notifications, total, notificationCount, readCount] = await Promise.all([
      filtered
        .include('reads', (reads) => reads.where({ userId }).select('readAt'))
        .include('alert', (alert) =>
          alert.select('fingerprint', 'type', 'status', 'entityType', 'entityId'),
        )
        .orderBy([(row) => row.createdAt.desc(), (row) => row.id.desc()])
        .offset(query.offset)
        .limit(query.limit)
        .all(),
      rowCount(filtered),
      rowCount(db.Notification),
      rowCount(db.NotificationRead.where({ userId })),
    ]);

    return {
      items: notifications.map((notification) => ({
        id: notification.id,
        event: notification.event,
        severity: notification.severity,
        title: notification.title,
        message: notification.message,
        read: notification.reads.length > 0,
        readAt: notification.reads[0]?.readAt ?? null,
        createdAt: notification.createdAt,
        alert: notification.alert,
      })),
      total,
      unreadTotal: Math.max(0, notificationCount - readCount),
      limit: query.limit,
      offset: query.offset,
    };
  }

  async unreadCount(userId: string) {
    const db = await models();
    const [notificationCount, readCount] = await Promise.all([
      rowCount(db.Notification),
      rowCount(db.NotificationRead.where({ userId })),
    ]);
    return { unread: Math.max(0, notificationCount - readCount) };
  }

  async markRead(userId: string, notificationId: string) {
    const db = await models();
    const notification = await db.Notification.whereUnique({ id: notificationId })
      .select('id')
      .first();
    if (!notification) throw new NotFoundException('Notification not found.');

    const read = await db.NotificationRead.upsert({
      create: { notificationId, userId },
      update: { readAt: new Date() },
      conflictOn: ['notificationId', 'userId'],
    });
    return { id: read.notificationId, read: true, readAt: read.readAt };
  }

  async markAllRead(userId: string) {
    const db = await models();
    const notifications = await db.Notification.where((row) =>
      row.reads.none((read) => read.userId.eq(userId)),
    )
      .select('id')
      .all();
    const now = new Date();
    await withTransaction(async (tx) => {
      for (const notification of notifications) {
        await tx.NotificationRead.upsert({
          create: { notificationId: notification.id, userId, readAt: now },
          update: { readAt: now },
          conflictOn: ['notificationId', 'userId'],
        });
      }
    });
    const unread = await this.unreadCount(userId);
    return { markedRead: notifications.length, unread: unread.unread };
  }

  userIdFromRequest(request: AuthenticatedRequest): string {
    const userId = request.auth?.user?.id;
    if (typeof userId !== 'string' || userId.length === 0) {
      throw new ForbiddenException('Notifications require a signed-in workspace user.');
    }
    return userId;
  }
}
