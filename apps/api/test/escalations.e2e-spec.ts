import { createHmac } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { all, closeDatabase, models } from '@workspace/db';
import request from 'supertest';
import type { App } from 'supertest/types';
import { EscalationService } from '../src/alerts/escalation.service';
import { WebhookDeliveryService } from '../src/alerts/webhook-delivery.service';
import { AppModule } from '../src/app.module';

const API_KEY = 'test-api-key';

function auth(): Record<string, string> {
  return { 'x-api-key': API_KEY };
}

describe('Escalation policies and channels (e2e)', () => {
  let app: INestApplication<App>;
  let escalations: EscalationService;
  let deliveries: WebhookDeliveryService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    escalations = app.get(EscalationService);
    deliveries = app.get(WebhookDeliveryService);
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  beforeEach(async () => {
    await (await models()).Escalation.where(all()).deleteAll();
    await (await models()).EscalationPolicy.where(all()).deleteAll();
    await (await models()).EscalationChannel.where(all()).deleteAll();
    await (await models()).AlertDelivery.where(all()).deleteAll();
    await (await models()).Notification.where(all()).deleteAll();
    await (await models()).StaffingAlert.where(all()).deleteAll();
  });

  describe('channels and policies API', () => {
    it('rejects unauthenticated access', async () => {
      await request(app.getHttpServer()).get('/admin/escalations/channels').expect(401);
      await request(app.getHttpServer())
        .post('/admin/escalations/channels')
        .send({ name: 'x', webhookUrl: 'https://example.test/hook' })
        .expect(401);
    });

    it('creates, lists (masking secrets), updates, and deletes channels', async () => {
      const created = await request(app.getHttpServer())
        .post('/admin/escalations/channels')
        .set(auth())
        .send({
          name: 'ops-webhook',
          webhookUrl: 'https://ops.example.test/aya',
          webhookSecret: 'channel-signing-secret-1',
        })
        .expect(201);

      expect(created.body).toMatchObject({
        name: 'ops-webhook',
        webhookUrl: 'https://ops.example.test/aya',
        webhookSecretConfigured: true,
        enabled: true,
      });
      expect(JSON.stringify(created.body)).not.toContain('channel-signing-secret-1');

      const listed = await request(app.getHttpServer())
        .get('/admin/escalations/channels')
        .set(auth())
        .expect(200);
      expect(listed.body).toHaveLength(1);
      expect(JSON.stringify(listed.body)).not.toContain('channel-signing-secret-1');

      const updated = await request(app.getHttpServer())
        .patch(`/admin/escalations/channels/${created.body.id}`)
        .set(auth())
        .send({ enabled: false })
        .expect(200);
      expect(updated.body).toMatchObject({ enabled: false, webhookSecretConfigured: true });

      await request(app.getHttpServer())
        .delete(`/admin/escalations/channels/${created.body.id}`)
        .set(auth())
        .expect(200);
      const after = await request(app.getHttpServer())
        .get('/admin/escalations/channels')
        .set(auth())
        .expect(200);
      expect(after.body).toHaveLength(0);
    });

    it('rejects duplicate channel names and invalid payloads', async () => {
      await request(app.getHttpServer())
        .post('/admin/escalations/channels')
        .set(auth())
        .send({ name: 'dup', webhookUrl: 'https://ops.example.test/aya' })
        .expect(201);
      await request(app.getHttpServer())
        .post('/admin/escalations/channels')
        .set(auth())
        .send({ name: 'dup', webhookUrl: 'https://ops.example.test/other' })
        .expect(400);
      await request(app.getHttpServer())
        .post('/admin/escalations/channels')
        .set(auth())
        .send({ name: 'bad', webhookUrl: 'not-a-url' })
        .expect(400);
      await request(app.getHttpServer())
        .post('/admin/escalations/channels')
        .set(auth())
        .send({
          name: 'bad-secret',
          webhookUrl: 'https://ops.example.test/x',
          webhookSecret: 'short',
        })
        .expect(400);
    });

    it('creates policies with channels and rejects unknown channel ids', async () => {
      const channel = await request(app.getHttpServer())
        .post('/admin/escalations/channels')
        .set(auth())
        .send({ name: 'oncall', webhookUrl: 'https://oncall.example.test/aya' })
        .expect(201);

      const policy = await request(app.getHttpServer())
        .post('/admin/escalations/policies')
        .set(auth())
        .send({
          name: 'stale-high-alerts',
          alertType: 'contract',
          minSeverity: 'high',
          escalateAfterMinutes: 30,
          repeatMinutes: 120,
          channelIds: [channel.body.id],
        })
        .expect(201);

      expect(policy.body).toMatchObject({
        name: 'stale-high-alerts',
        alertType: 'contract',
        minSeverity: 'high',
        escalateAfterMinutes: 30,
        repeatMinutes: 120,
        enabled: true,
      });
      expect(policy.body.channels).toEqual([{ id: channel.body.id, name: 'oncall' }]);

      await request(app.getHttpServer())
        .post('/admin/escalations/policies')
        .set(auth())
        .send({ name: 'missing-channels', channelIds: ['does-not-exist'] })
        .expect(400);

      const updated = await request(app.getHttpServer())
        .patch(`/admin/escalations/policies/${policy.body.id}`)
        .set(auth())
        .send({ minSeverity: 'medium', enabled: false })
        .expect(200);
      expect(updated.body).toMatchObject({ minSeverity: 'medium', enabled: false });

      await request(app.getHttpServer())
        .delete(`/admin/escalations/policies/${policy.body.id}`)
        .set(auth())
        .expect(200);
    });
  });

  describe('escalation worker flow', () => {
    async function seedAlert(secondsOpen: number) {
      const now = Date.now();
      return (await models()).StaffingAlert.create({
        fingerprint: `test:escalation:${secondsOpen}`,
        type: 'contract',
        severity: 'high',
        status: 'open',
        entityType: 'contract',
        entityId: `contract-${secondsOpen}`,
        message: 'Contract expires soon',
        data: JSON.stringify({ daysLeft: 3 }),
        firstSeenAt: new Date(now - 3_600_000),
        lastSeenAt: new Date(now),
        lastEventAt: new Date(now - secondsOpen * 1_000),
      });
    }

    it('escalates stale open alerts to channel webhooks with the channel signature', async () => {
      const received: Array<{ signature: string | null; event: string | null; body: unknown }> = [];
      const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (_input, init) => {
        const headers = new Headers(init?.headers);
        received.push({
          signature: headers.get('x-aya-signature'),
          event: headers.get('x-aya-event'),
          body: JSON.parse(String(init?.body)),
        });
        return new Response(null, { status: 204 });
      });

      try {
        const alert = await seedAlert(90 * 60); // open and quiet for 90 minutes
        const channel = await request(app.getHttpServer())
          .post('/admin/escalations/channels')
          .set(auth())
          .send({
            name: 'ops',
            webhookUrl: 'https://ops.example.test/escalate',
            webhookSecret: 'channel-signing-secret-1',
          })
          .expect(201);
        await request(app.getHttpServer())
          .post('/admin/escalations/policies')
          .set(auth())
          .send({
            name: 'after-60m',
            minSeverity: 'high',
            escalateAfterMinutes: 60,
            channelIds: [channel.body.id],
          })
          .expect(201);

        const summary = await escalations.escalate(new Date());
        expect(summary).toMatchObject({ policies: 1, candidates: 1, escalated: 1, repeated: 0 });

        const delivery = await (await models()).AlertDelivery.where({
          alertId: alert.id,
          event: 'escalated',
        }).first();
        if (!delivery) throw new Error('Expected an escalated delivery');
        expect(delivery.destination).toBe('https://ops.example.test/escalate');
        expect(delivery.secret).toBe('channel-signing-secret-1');

        const sent = await deliveries.processPending(10, new Date());
        expect(sent).toMatchObject({ claimed: 1, delivered: 1, failed: 0 });
        expect(received).toHaveLength(1);
        expect(received[0].event).toBe('escalated');
        const expected = createHmac('sha256', 'channel-signing-secret-1')
          .update(JSON.stringify(received[0].body))
          .digest('hex');
        expect(received[0].signature).toBe(`sha256=${expected}`);

        // A second run must not re-escalate (repeatMinutes defaults to 0).
        const second = await escalations.escalate(new Date());
        expect(second).toMatchObject({ escalated: 0, repeated: 0, candidates: 1 });
        const afterSecond = await deliveries.processPending(10, new Date());
        expect(afterSecond.claimed).toBe(0);
        expect(received).toHaveLength(1);

        // In-app notification is created for the escalation.
        const notification = await (await models()).Notification.where({
          alertId: alert.id,
          event: 'escalated',
        }).first();
        expect(notification).not.toBeNull();
        expect(notification?.title).toContain('after-60m');
      } finally {
        fetchMock.mockRestore();
        await (await models()).Escalation.where(all()).deleteAll();
        await (await models()).EscalationPolicy.where(all()).deleteAll();
        await (await models()).EscalationChannel.where(all()).deleteAll();
        await (await models()).StaffingAlert.where(all()).deleteAll();
      }
    });

    it('respects severity floors, type filters, freshness, and repeat intervals', async () => {
      const fetchMock = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response(null, { status: 204 }));
      try {
        const db = await models();
        const channel = await db.EscalationChannel.create({
          name: 'all',
          webhookUrl: 'https://ops.example.test/all',
        });
        const policy = await db.EscalationPolicy.create({
          name: 'high-contracts',
          alertType: 'contract',
          minSeverity: 'high',
          escalateAfterMinutes: 60,
          repeatMinutes: 30,
          enabled: true,
          targets: (rows: any) => rows.create({ channelId: channel.id }),
        });

        const staleHighContract = await seedAlert(120 * 60); // matches
        const staleMediumContract = await db.StaffingAlert.create({
          fingerprint: 'test:escalation:medium',
          type: 'contract',
          severity: 'medium',
          status: 'open',
          entityType: 'contract',
          entityId: 'contract-medium',
          message: 'Contract expires soon',
          data: '{}',
          firstSeenAt: new Date(Date.now() - 3_600_000),
          lastSeenAt: new Date(),
          lastEventAt: new Date(Date.now() - 120 * 60_000),
        });
        const staleHighBench = await db.StaffingAlert.create({
          fingerprint: 'test:escalation:bench',
          type: 'bench',
          severity: 'high',
          status: 'open',
          entityType: 'developer',
          entityId: 'developer-1',
          message: 'Bench time high',
          data: '{}',
          firstSeenAt: new Date(Date.now() - 3_600_000),
          lastSeenAt: new Date(),
          lastEventAt: new Date(Date.now() - 120 * 60_000),
        });
        const freshHighContract = await seedAlert(10 * 60); // only quiet 10 minutes

        const first = await escalations.escalate(new Date());
        expect(first.candidates).toBe(1);
        expect(first.escalated).toBe(1);

        // Repeat: policy repeats every 30 minutes; the escalation just happened.
        const second = await escalations.escalate(new Date(Date.now() + 10 * 60_000));
        expect(second.escalated).toBe(0);
        expect(second.repeated).toBe(0);

        const third = await escalations.escalate(new Date(Date.now() + 31 * 60_000));
        expect(third.repeated).toBe(1);

        const escalationRows = await (await models()).Escalation.where({
          policyId: policy.id,
        }).all();
        expect(escalationRows).toHaveLength(1);
        expect(escalationRows[0].alertId).toBe(staleHighContract.id);
        expect(staleMediumContract).toBeDefined();
        expect(staleHighBench).toBeDefined();
        expect(freshHighContract).toBeDefined();
      } finally {
        fetchMock.mockRestore();
        await (await models()).Escalation.where(all()).deleteAll();
        await (await models()).EscalationPolicy.where(all()).deleteAll();
        await (await models()).EscalationChannel.where(all()).deleteAll();
        await (await models()).StaffingAlert.where(all()).deleteAll();
      }
    });

    it('delivers channel escalations even when the global webhook is unset', async () => {
      const previousUrl = process.env.ALERT_WEBHOOK_URL;
      const previousSecret = process.env.ALERT_WEBHOOK_SECRET;
      Reflect.deleteProperty(process.env, 'ALERT_WEBHOOK_URL');
      Reflect.deleteProperty(process.env, 'ALERT_WEBHOOK_SECRET');

      const received: string[] = [];
      const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (_input, init) => {
        const headers = new Headers(init?.headers);
        received.push(headers.get('x-aya-signature') ?? 'unsigned');
        return new Response(null, { status: 204 });
      });

      try {
        const alert = await seedAlert(90 * 60);
        // Lifecycle deliveries created without a global webhook have no
        // destination and must not crowd channel deliveries out of the batch.
        const db = await models();
        await db.AlertDelivery.createAll(
          Array.from({ length: 30 }, (_, index) => ({
            alertId: alert.id,
            event: 'opened',
            snapshot: '{}',
            status: 'pending',
            destination: null,
            nextAttemptAt: new Date(0),
            createdAt: new Date(Date.now() - 60_000 - index * 1_000),
          })),
        );
        // Unsigned channel: no secret configured.
        const channel = await db.EscalationChannel.create({
          name: 'unsigned',
          webhookUrl: 'https://ops.example.test/unsigned',
        });
        await db.EscalationPolicy.create({
          name: 'no-global',
          escalateAfterMinutes: 60,
          targets: (rows: any) => rows.create({ channelId: channel.id }),
        });

        await escalations.escalate(new Date());
        const sent = await deliveries.processPending(10, new Date());
        expect(sent).toMatchObject({ claimed: 1, delivered: 1 });
        expect(received).toEqual(['unsigned']);

        await (await models()).StaffingAlert.where({ id: alert.id }).deleteFirst();
      } finally {
        fetchMock.mockRestore();
        if (previousUrl !== undefined) process.env.ALERT_WEBHOOK_URL = previousUrl;
        else Reflect.deleteProperty(process.env, 'ALERT_WEBHOOK_URL');
        if (previousSecret !== undefined) process.env.ALERT_WEBHOOK_SECRET = previousSecret;
        else Reflect.deleteProperty(process.env, 'ALERT_WEBHOOK_SECRET');
        await (await models()).Escalation.where(all()).deleteAll();
        await (await models()).EscalationPolicy.where(all()).deleteAll();
        await (await models()).EscalationChannel.where(all()).deleteAll();
        await (await models()).StaffingAlert.where(all()).deleteAll();
      }
    });
  });
});
