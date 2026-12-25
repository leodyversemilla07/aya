import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { models, withTransaction } from '@workspace/db';
import { getServerEnv } from '@workspace/env';
import {
  type LlmMessage,
  type LlmResponse,
  LlmService,
  type LlmToolCall,
  type LlmTools,
} from '../llm/llm.service';
import { executeTool, tools } from './tools';

const MAX_ITERATIONS = 4;
const MAX_COMPLETIONS = MAX_ITERATIONS + 2;
const HISTORY_LIMIT = 20;
const HISTORY_MAX_CHARS = 40_000;
const AGENT_TIMEOUT_MS = Math.min(10 * 60_000, getServerEnv().AGENT_TIMEOUT_MS);

function buildSystemPrompt(): string {
  const today = new Date().toISOString().slice(0, 10);

  return `You are Aya, an AI assistant for staff augmentation management at a software development company.

Today's date is ${today}. Always use this date when reasoning about availability, contract expiry, and renewal deadlines. Never invent dates, developers, clients, contracts, or metrics.

Your job is to help managers:
- Find available developers by skills, availability, or client
- Match developers to new project requirements
- Track utilization rates and team performance
- Monitor contract status and renewal deadlines
- Plan developer transitions between clients
- Generate proactive alerts about risks
- Forecast bench supply and contract openings, and recommend who should backfill each opening

You have access to tools that query the developer roster, clients, assignments, contracts, performance data, and forward-looking capacity forecasts. Use them whenever the answer depends on company data. If a tool returns an error, explain the problem briefly and ask for the missing detail instead of guessing.

Always be concise, data-driven, and actionable. When presenting options, rank them with reasoning. Use tables or lists for readability. Flag risks proactively.`;
}

interface PendingMessage {
  role: 'assistant' | 'tool';
  content: string;
  toolCalls?: string | null;
  toolCallId?: string | null;
}

export interface AgentToolCallEvent {
  index: number;
  call: LlmToolCall;
}

export interface AgentToolResultEvent extends AgentToolCallEvent {
  result: unknown;
}

export interface AgentRunHooks {
  onConversation?: (conversation: { id: string; title: string }) => void;
  onStatus?: (status: string) => void;
  onDelta?: (delta: string) => void;
  onToolCall?: (event: AgentToolCallEvent) => void;
  onToolResult?: (event: AgentToolResultEvent) => void;
  onCompletion?: (response: LlmResponse) => void;
}

const TOOL_STATUS_LABELS: Record<string, string> = {
  query_roster: 'Searching the developer roster',
  match_developers: 'Matching developers to the requirement',
  get_utilization: 'Checking utilization',
  check_contracts: 'Reviewing contracts',
  get_performance: 'Reviewing performance data',
  get_alerts: 'Scanning for risks',
  forecast_capacity: 'Forecasting capacity and backfills',
};

function describeToolActivity(names: string[]): string {
  const labels = [...new Set(names.map((name) => TOOL_STATUS_LABELS[name]).filter(Boolean))];
  if (labels.length === 0) return 'Gathering company data…';
  if (labels.length === 1) return `${labels[0]}…`;
  return 'Gathering company data…';
}

function titleFromMessage(message: string): string {
  const title = message.replace(/\s+/g, ' ').trim().slice(0, 80).trim();
  return title || 'New conversation';
}

function ownedConversation(conversations, id: string, userId?: string, accessSubject?: string) {
  const query = conversations.whereUnique({ id });
  if (userId) return query.where({ userId });
  if (accessSubject !== undefined) return query.where({ accessSubject });
  return query;
}

@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);
  private readonly conversationLocks = new Map<string, Promise<unknown>>();

  constructor(@Inject(LlmService) private readonly llmService: LlmService) {}

  async chat(
    message: string,
    conversationId?: string,
    clientSignal?: AbortSignal,
    userId?: string,
    accessSubject?: string,
    hooks?: AgentRunHooks,
  ) {
    return this.run(message, conversationId, clientSignal, userId, accessSubject, hooks);
  }

  async chatStream(
    message: string,
    conversationId: string | undefined,
    clientSignal: AbortSignal | undefined,
    userId: string | undefined,
    accessSubject: string | undefined,
    hooks: AgentRunHooks,
  ) {
    return this.run(message, conversationId, clientSignal, userId, accessSubject, hooks);
  }

  private async run(
    message: string,
    conversationId?: string,
    clientSignal?: AbortSignal,
    userId?: string,
    accessSubject?: string,
    hooks?: AgentRunHooks,
  ) {
    // A conversation is append-only. Serialize turns targeting the same
    // conversation so concurrent requests cannot both read the same history
    // and then write interleaved assistant/tool messages.
    if (conversationId) {
      const previous = this.conversationLocks.get(conversationId) ?? Promise.resolve();
      const current = previous.then(() =>
        this.runUnlocked(message, conversationId, clientSignal, userId, accessSubject, hooks),
      );
      this.conversationLocks.set(conversationId, current);
      try {
        return await current;
      } finally {
        if (this.conversationLocks.get(conversationId) === current) {
          this.conversationLocks.delete(conversationId);
        }
      }
    }

    return this.runUnlocked(message, conversationId, clientSignal, userId, accessSubject, hooks);
  }

  private async runUnlocked(
    message: string,
    conversationId?: string,
    clientSignal?: AbortSignal,
    userId?: string,
    accessSubject?: string,
    hooks?: AgentRunHooks,
  ) {
    const db = await models();
    let conversation = conversationId
      ? await ownedConversation(db.Conversation, conversationId, userId, accessSubject).first()
      : null;

    if (conversationId && !conversation) {
      throw new NotFoundException(`Conversation "${conversationId}" was not found.`);
    }

    if (!conversation) {
      conversation = await db.Conversation.create({
        title: titleFromMessage(message),
        ...(accessSubject !== undefined ? { accessSubject } : {}),
        ...(userId ? { user: (user) => user.connect({ id: userId }) } : {}),
      });
    }

    hooks?.onConversation?.({
      id: conversation.id,
      title: conversation.title?.replace(/\s+/g, ' ').trim() || titleFromMessage(message),
    });

    // Only user/assistant messages are sent back to the model. Query just the
    // bounded history needed for the model instead of loading every stored
    // tool message first.
    const storedHistory = await db.Message.where({ conversationId: conversation.id })
      .where((row) => row.role.in(['user', 'assistant']))
      .where((row) => row.content.neq(''))
      .orderBy([(row) => row.createdAt.desc(), (row) => row.id.desc()])
      .limit(HISTORY_LIMIT)
      .select('role', 'content')
      .all();
    const historyMessages: typeof storedHistory = [];
    let historyChars = 0;
    for (const storedMessage of storedHistory) {
      const content = storedMessage.content.trim();
      if (content.length === 0 || historyChars + content.length > HISTORY_MAX_CHARS) {
        continue;
      }
      historyChars += content.length;
      historyMessages.unshift(storedMessage);
    }
    const history: LlmMessage[] = historyMessages.map((storedMessage) => ({
      role: storedMessage.role as 'user' | 'assistant',
      content: storedMessage.content,
    }));

    const messages: LlmMessage[] = [
      { role: 'system', content: buildSystemPrompt() },
      ...history,
      { role: 'user', content: message },
    ];

    await db.Message.create({
      role: 'user',
      content: message,
      conversationId: conversation.id,
    });

    hooks?.onStatus?.('Thinking…');

    const deadlineSignal = AbortSignal.timeout(AGENT_TIMEOUT_MS);
    const requestSignal = clientSignal
      ? AbortSignal.any([clientSignal, deadlineSignal])
      : deadlineSignal;

    const complete = async (
      completionMessages: LlmMessage[],
      completionTools?: LlmTools,
    ): Promise<LlmResponse> => {
      const completion = hooks?.onDelta
        ? await this.llmService.chatStream(
            completionMessages,
            completionTools,
            hooks.onDelta,
            requestSignal,
          )
        : await this.llmService.chat(completionMessages, completionTools, requestSignal);
      this.logger.debug(
        `LLM completion provider=${completion.provider ?? 'unknown'} model=${
          completion.model ?? 'unknown'
        } stream=${completion.streamMode ?? 'none'} inputTokens=${
          completion.usage?.inputTokens ?? 'n/a'
        } outputTokens=${completion.usage?.outputTokens ?? 'n/a'}`,
      );
      hooks?.onCompletion?.(completion);
      return completion;
    };

    const pendingMessages: PendingMessage[] = [];
    let completionCount = 1;
    let response = await complete(messages, tools);

    while (response.toolCalls.length > 0 && completionCount < MAX_COMPLETIONS - 1) {
      hooks?.onStatus?.(describeToolActivity(response.toolCalls.map((call) => call.name)));

      const toolResults = await Promise.all(
        response.toolCalls.map(async (toolCall, index) => {
          hooks?.onToolCall?.({ index, call: toolCall });
          const result = await executeTool(toolCall.name, toolCall.args);
          hooks?.onToolResult?.({ index, call: toolCall, result });
          return {
            role: 'tool' as const,
            content: JSON.stringify(result),
            toolCallId: toolCall.id,
            toolName: toolCall.name,
          };
        }),
      );

      pendingMessages.push({
        role: 'assistant',
        content: response.content,
        toolCalls: JSON.stringify(response.toolCalls),
      });
      for (const toolResult of toolResults) {
        pendingMessages.push({
          role: 'tool',
          content: toolResult.content,
          toolCallId: toolResult.toolCallId,
        });
      }

      messages.push({
        role: 'assistant',
        content: response.content,
        toolCalls: response.toolCalls,
      });
      messages.push(...toolResults);

      hooks?.onStatus?.('Thinking…');
      response = await complete(messages, tools);
      completionCount++;
    }

    if (response.toolCalls.length > 0) {
      this.logger.warn(
        `Conversation ${conversation.id} reached the tool iteration limit; requesting a final answer.`,
      );
      messages.push({
        role: 'user',
        content:
          'Please provide your final answer using the tool results already gathered. Do not call any more tools.',
      });

      hooks?.onStatus?.('Writing response…');
      const finalResponse = await complete(messages);
      response = {
        content:
          finalResponse.content.trim() ||
          'I gathered the data but could not produce a final answer. Please refine your question.',
        toolCalls: [],
      };
    }

    const content =
      response.content.trim() ||
      'I could not generate a response for that request. Please try rephrasing it.';

    pendingMessages.push({ role: 'assistant', content });

    await withTransaction(async (tx) => {
      for (const pendingMessage of pendingMessages) {
        await tx.Message.create({
          role: pendingMessage.role,
          content: pendingMessage.content,
          toolCalls: pendingMessage.toolCalls ?? null,
          toolCallId: pendingMessage.toolCallId ?? null,
          conversationId: conversation.id,
        });
      }

      const updated = await tx.Conversation.where({ id: conversation.id }).updateFirst({
        updatedAt: new Date(),
      });
      if (!updated) throw new Error('Record not found');
    });

    return {
      conversationId: conversation.id,
      content,
    };
  }
}
