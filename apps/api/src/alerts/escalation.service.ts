import { Injectable } from '@nestjs/common';
import { prisma } from '@workspace/db';
import { alertSnapshotFrom } from './alert-scanner.service';

export interface EscalationRunSummary {
  policies: number;
  candidates: number;
  escalated: number;
  repeated: number;
  durationMs: number;
}

const SEVERITY_RANK: Record<string, number> = {
  low: 0,
  medium: 1,
  high: 2,
};

@Injectable()
export class EscalationService {
  /**
   * Escalates stale open alerts to the webhook channels configured on enabled
   * policies. Every escalation is delivered through the normal AlertDelivery
   * outbox (at-least-once, signed with the channel's own secret), and is
   * deduplicated per policy + channel + alert; policies with repeatMinutes
   * re-escalate the same alert on that interval.
   */
  async escalate(now = new Date()): Promise<EscalationRunSummary> {
    const startedAt = Date.now();
    const summary: EscalationRunSummary = {
      policies: 0,
      candidates: 0,
      escalated: 0,
      repeated: 0,
      durationMs: 0,
    };

    const policies = await prisma.escalationPolicy.findMany({
      where: { enabled: true },
      include: {
        targets: { include: { channel: true } },
      },
    });

    for (const policy of policies) {
      const channels = policy.targets
        .map((target) => target.channel)
        .filter((channel) => channel.enabled);
      if (channels.length === 0) continue;
      summary.policies++;

      const minRank = SEVERITY_RANK[policy.minSeverity] ?? 1;
      const staleBefore = new Date(now.getTime() - policy.escalateAfterMinutes * 60_000);
      const candidates = await prisma.staffingAlert.findMany({
        where: {
          status: 'open',
          lastEventAt: { lte: staleBefore },
          ...(policy.alertType === 'all' ? {} : { type: policy.alertType }),
        },
        orderBy: [{ lastEventAt: 'asc' }, { id: 'asc' }],
      });

      for (const alert of candidates) {
        if ((SEVERITY_RANK[alert.severity] ?? 1) < minRank) continue;
        summary.candidates++;

        for (const channel of channels) {
          const prior = await prisma.escalation.findUnique({
            where: {
              policyId_channelId_alertId: {
                policyId: policy.id,
                channelId: channel.id,
                alertId: alert.id,
              },
            },
          });

          if (prior) {
            const repeatDue =
              policy.repeatMinutes > 0 &&
              prior.escalatedAt.getTime() <= now.getTime() - policy.repeatMinutes * 60_000;
            if (!repeatDue) continue;
          }

          const snapshot = alertSnapshotFrom(alert);
          await prisma.$transaction(async (tx) => {
            const delivery = await tx.alertDelivery.create({
              data: {
                alertId: alert.id,
                event: 'escalated',
                snapshot: JSON.stringify(snapshot),
                status: 'pending',
                destination: channel.webhookUrl,
                secret: channel.webhookSecret,
                nextAttemptAt: now,
              },
            });
            await tx.notification.create({
              data: {
                alertId: alert.id,
                deliveryId: delivery.id,
                event: 'escalated',
                severity: snapshot.severity,
                title: `Alert escalated via ${policy.name}`,
                message: `${snapshot.message} — escalated to ${channel.name}.`,
                createdAt: now,
              },
            });
            await tx.escalation.upsert({
              where: {
                policyId_channelId_alertId: {
                  policyId: policy.id,
                  channelId: channel.id,
                  alertId: alert.id,
                },
              },
              create: {
                policyId: policy.id,
                channelId: channel.id,
                alertId: alert.id,
                escalatedAt: now,
              },
              update: { escalatedAt: now },
            });
          });

          if (prior) {
            summary.repeated++;
          } else {
            summary.escalated++;
          }
        }
      }
    }

    summary.durationMs = Date.now() - startedAt;
    return summary;
  }
}
