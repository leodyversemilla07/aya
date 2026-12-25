import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { models } from '@workspace/db';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { LlmService } from '../src/llm/llm.service';

describe('AgentController (e2e)', () => {
  let app: INestApplication<App>;
  const llmChat = jest.fn();
  const llmChatStream = jest.fn();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(LlmService)
      .useValue({ chat: llmChat, chatStream: llmChatStream })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    await (await models()).ChatUsage.where({ subject: 'api-key' }).deleteAll();
  });

  afterAll(async () => {
    await app.close();
    const db = await models();
    await db.ChatUsage.where({ subject: 'api-key' }).deleteAll();
    await db.Conversation.where((row: any) =>
      row.title.in(['Find React developers', 'Stream this answer']),
    ).deleteAll();
  });

  beforeEach(() => {
    llmChat.mockReset();
    llmChatStream.mockReset();
  });

  it('executes a tool call and persists the final answer', async () => {
    llmChat
      .mockResolvedValueOnce({
        content: '',
        toolCalls: [
          {
            id: 'call_roster',
            name: 'query_roster',
            args: { skills: ['React'], onBench: null },
          },
        ],
      })
      .mockResolvedValueOnce({
        content: 'The roster query completed.',
        toolCalls: [],
      });

    const response = await request(app.getHttpServer())
      .post('/agent/chat')
      .set('x-api-key', 'test-api-key')
      .send({ message: 'Find React developers' })
      .expect(200);

    expect(response.body).toMatchObject({ content: 'The roster query completed.' });
    expect(Number(response.headers['x-chat-quota-limit'])).toBeGreaterThan(0);
    expect(Number(response.headers['x-chat-quota-used'])).toBeGreaterThanOrEqual(1);
    expect(llmChat).toHaveBeenCalledTimes(2);

    const secondRequestMessages = llmChat.mock.calls[1]?.[0] as Array<{ role: string }>;
    expect(secondRequestMessages.some((message) => message.role === 'tool')).toBe(true);

    const conversation = await request(app.getHttpServer())
      .get(`/conversations/${response.body.conversationId}`)
      .set('x-api-key', 'test-api-key')
      .expect(200);

    expect(conversation.body.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'user', content: 'Find React developers' }),
        expect.objectContaining({ role: 'assistant', content: 'The roster query completed.' }),
      ]),
    );

    await (await models()).Conversation.where({ id: response.body.conversationId }).deleteFirst();
  });

  it('streams status, deltas, and a final answer over SSE', async () => {
    llmChatStream.mockImplementation(
      async (
        _messages: unknown,
        _tools: unknown,
        onDelta: (delta: string) => void,
      ): Promise<{ content: string; toolCalls: never[] }> => {
        onDelta('Streaming ');
        onDelta('answer.');
        return { content: 'Streaming answer.', toolCalls: [] };
      },
    );

    const response = await request(app.getHttpServer())
      .post('/agent/chat/stream')
      .set('x-api-key', 'test-api-key')
      .set('accept', 'text/event-stream')
      .send({ message: 'Stream this answer' })
      .expect(200)
      .expect('content-type', /text\/event-stream/);

    expect(response.text).toContain('event: conversation');
    expect(response.text).toContain('event: status');
    expect(response.text).toContain('event: delta');
    expect(response.text).toContain('Streaming ');
    expect(response.text).toContain('event: done');
    expect(response.text).toContain('"conversationId"');

    const doneEvent = response.text.split('\n\n').find((block) => block.includes('event: done'));
    const dataLine = doneEvent?.split('\n').find((line) => line.startsWith('data: '));
    const payload = JSON.parse(dataLine?.slice(6) ?? '{}') as {
      conversationId?: string;
      content?: string;
    };
    expect(payload.content).toBe('Streaming answer.');
    expect(payload.conversationId).toEqual(expect.any(String));

    const conversation = await request(app.getHttpServer())
      .get(`/conversations/${payload.conversationId}`)
      .set('x-api-key', 'test-api-key')
      .expect(200);

    expect(conversation.body.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'user', content: 'Stream this answer' }),
        expect.objectContaining({ role: 'assistant', content: 'Streaming answer.' }),
      ]),
    );

    await (await models()).Conversation.where({ id: payload.conversationId }).deleteFirst();
  });

  it('rejects invalid streaming requests before opening the stream', async () => {
    await request(app.getHttpServer())
      .post('/agent/chat/stream')
      .set('x-api-key', 'test-api-key')
      .send({ message: '' })
      .expect(400);
  });

  it('serializes concurrent turns on one conversation', async () => {
    const subject = `api-key:${createHash('sha256').update('test-api-key').digest('hex')}`;
    const conversation = await (await models()).Conversation.create({
      title: 'Concurrent turns',
      accessSubject: subject,
    });
    llmChat.mockImplementation(async (messages: Array<{ role: string; content: string }>) => {
      await new Promise((resolve) => setTimeout(resolve, 25));
      const userMessage = messages.at(-1)?.content ?? '';
      return { content: `Answer for ${userMessage}`, toolCalls: [] };
    });

    try {
      const responses = await Promise.all([
        request(app.getHttpServer())
          .post('/agent/chat')
          .set('x-api-key', 'test-api-key')
          .send({ message: 'first turn', conversationId: conversation.id }),
        request(app.getHttpServer())
          .post('/agent/chat')
          .set('x-api-key', 'test-api-key')
          .send({ message: 'second turn', conversationId: conversation.id }),
      ]);

      expect(responses.map((response) => response.status)).toEqual([200, 200]);
      expect(llmChat).toHaveBeenCalledTimes(2);
      const secondMessages = llmChat.mock.calls[1]?.[0] as Array<{
        role: string;
        content: string;
      }>;
      expect(secondMessages).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ role: 'assistant', content: 'Answer for first turn' }),
          expect.objectContaining({ role: 'user', content: 'second turn' }),
        ]),
      );
    } finally {
      await (await models()).Conversation.where({ id: conversation.id }).deleteFirst();
    }
  });
});
