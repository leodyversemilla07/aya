import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, models, or, rowCount } from '@workspace/db';
import { executeTool } from './agent/tools';
import { addDays, occupiedAssignment, startOfToday } from './domain/staffing';

function ownedConversation(conversations, id: string, userId?: string, accessSubject?: string) {
  const query = conversations.whereUnique({ id });
  if (userId) return query.where({ userId });
  if (accessSubject !== undefined) return query.where({ accessSubject });
  return query;
}

@Injectable()
export class AppService {
  getHello(): string {
    return 'Hello World!';
  }

  getHealth() {
    return {
      status: 'ok',
      service: 'aya-api',
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  async getReadiness() {
    try {
      // A real model query verifies that the database is reachable and that
      // the expected schema has actually been applied.
      const db = await models();
      await db.Developer.select('id').first();
    } catch {
      throw new ServiceUnavailableException('The database is not ready.');
    }

    return {
      status: 'ready',
      service: 'aya-api',
      timestamp: new Date().toISOString(),
    };
  }

  async getStats() {
    const today = startOfToday();
    const inThirtyDays = addDays(today, 30);
    const db = await models();

    const [
      developers,
      clients,
      assigned,
      activeContracts,
      expiringContracts,
      benchOver14Days,
      conversations,
      alerts,
    ] = await Promise.all([
      rowCount(db.Developer),
      rowCount(db.Client),
      rowCount(
        db.Developer.where((row) =>
          row.assignments.some((assignment) => occupiedAssignment(assignment, today)),
        ),
      ),
      rowCount(
        db.Contract.where({ status: 'active' })
          .where((row) => row.startDate.lte(today))
          .where((row) => row.endDate.gte(today)),
      ),
      rowCount(
        db.Contract.where((row) => row.status.in(['active', 'renewing']))
          .where((row) => row.startDate.lte(today))
          .where((row) => row.endDate.gte(today))
          .where((row) => row.endDate.lte(inThirtyDays)),
      ),
      rowCount(
        db.Developer.where((row) => row.benchSince.lt(addDays(today, -14))).where((row) =>
          row.assignments.none((assignment) => occupiedAssignment(assignment, today)),
        ),
      ),
      rowCount(db.Conversation),
      // Reuse the agent's alert logic so the dashboard headline matches the
      // alerts the assistant reports.
      executeTool('get_alerts', { type: 'all' }),
    ]);

    const onBench = Math.max(developers - assigned, 0);
    const openAlerts = Array.isArray(alerts) ? alerts.length : 0;

    return {
      developers,
      onBench,
      assigned,
      clients,
      activeContracts,
      expiringContracts,
      openAlerts,
      benchOver14Days,
      conversations,
      utilizationRate: developers > 0 ? Math.round((assigned / developers) * 100) : 0,
      updatedAt: new Date().toISOString(),
    };
  }

  async listConversations(userId?: string, accessSubject?: string) {
    const db = await models();
    let filtered = db.Conversation;
    if (userId) filtered = filtered.where({ userId });
    else if (accessSubject) filtered = filtered.where({ accessSubject });

    const conversations = await filtered
      .include('messages', (messages) =>
        messages.combine({
          recent: messages
            .orderBy((row) => row.createdAt.desc())
            .limit(10)
            .select('role', 'content', 'createdAt'),
          count: messages.count(),
        }),
      )
      .orderBy((row) => row.updatedAt.desc())
      .limit(50)
      .all();

    return conversations.map((conversation) => {
      const recent = conversation.messages.recent;
      // Prefer the earliest recent user message so the sidebar preview shows
      // what the conversation was about, not just the latest assistant reply.
      const previewMessage =
        [...recent].reverse().find((message) => message.role === 'user') ??
        recent.find((message) => message.content.trim().length > 0);

      return {
        id: conversation.id,
        title: conversation.title?.replace(/\s+/g, ' ').trim() || 'Untitled conversation',
        preview: previewMessage?.content.replace(/\s+/g, ' ').slice(0, 120) ?? '',
        messageCount: Number(conversation.messages.count),
        lastMessageAt: recent[0]?.createdAt ?? conversation.updatedAt,
        updatedAt: conversation.updatedAt,
      };
    });
  }

  async getConversation(
    id: string,
    options: { limit?: number; before?: string } = {},
    userId?: string,
    accessSubject?: string,
  ) {
    const db = await models();
    const conversation = await ownedConversation(db.Conversation, id, userId, accessSubject)
      .select('id', 'title', 'createdAt', 'updatedAt')
      .first();

    if (!conversation) {
      throw new NotFoundException(`Conversation "${id}" was not found.`);
    }

    const limit = options.limit ?? 100;
    let messages = db.Message.where({ conversationId: id })
      .where((row) => row.role.in(['user', 'assistant']))
      .where((row) => row.content.neq(''));

    if (options.before) {
      const cursor = await db.Message.whereUnique({ id: options.before })
        .select('createdAt', 'id', 'conversationId')
        .first();
      if (!cursor || cursor.conversationId !== id) {
        throw new NotFoundException(`Message "${options.before}" was not found.`);
      }
      const cursorCreatedAt = cursor.createdAt;
      const cursorId = cursor.id;
      messages = messages.where((row) =>
        or(
          row.createdAt.lt(cursorCreatedAt),
          and(row.createdAt.eq(cursorCreatedAt), row.id.lt(cursorId)),
        ),
      );
    }

    const storedMessages = await messages
      .orderBy([(row) => row.createdAt.desc(), (row) => row.id.desc()])
      .limit(limit + 1)
      .all();
    const hasMore = storedMessages.length > limit;
    const page = storedMessages.slice(0, limit);
    const nextCursor = hasMore ? (page[page.length - 1]?.id ?? null) : null;

    return {
      id: conversation.id,
      title: conversation.title?.replace(/\s+/g, ' ').trim() || 'Untitled conversation',
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      messages: [...page]
        .reverse()
        .filter((message) => message.content.trim().length > 0)
        .map((message) => ({
          id: message.id,
          role: message.role,
          content: message.content,
          createdAt: message.createdAt,
        })),
      hasMore,
      nextCursor,
    };
  }

  async deleteConversation(id: string, userId?: string, accessSubject?: string) {
    const db = await models();
    const conversation = await ownedConversation(db.Conversation, id, userId, accessSubject)
      .select('id')
      .first();

    if (!conversation) {
      throw new NotFoundException(`Conversation "${id}" was not found.`);
    }

    await db.Conversation.where({ id }).deleteFirst();
    return { deleted: true, id };
  }
}
