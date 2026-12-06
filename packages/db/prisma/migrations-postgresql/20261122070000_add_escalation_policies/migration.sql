-- Escalation policies and multi-channel webhook targets for staffing alerts.
CREATE TABLE "EscalationChannel" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "webhookUrl" TEXT NOT NULL,
    "webhookSecret" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE UNIQUE INDEX "EscalationChannel_name_key" ON "EscalationChannel"("name");

-- CreateTable
CREATE TABLE "EscalationPolicy" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "alertType" TEXT NOT NULL DEFAULT 'all',
    "minSeverity" TEXT NOT NULL DEFAULT 'medium',
    "escalateAfterMinutes" INTEGER NOT NULL DEFAULT 60,
    "repeatMinutes" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE UNIQUE INDEX "EscalationPolicy_name_key" ON "EscalationPolicy"("name");

-- CreateTable
CREATE TABLE "EscalationPolicyTarget" (
    "policyId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,

    PRIMARY KEY ("policyId", "channelId"),
    CONSTRAINT "EscalationPolicyTarget_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "EscalationPolicy" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EscalationPolicyTarget_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "EscalationChannel" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Escalation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "policyId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "escalatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Escalation_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "EscalationPolicy" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Escalation_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "EscalationChannel" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Escalation_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "StaffingAlert" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Escalation_policyId_channelId_alertId_key" ON "Escalation"("policyId", "channelId", "alertId");
CREATE INDEX "Escalation_alertId_idx" ON "Escalation"("alertId");

-- Per-destination signing secret for channel deliveries.
ALTER TABLE "AlertDelivery" ADD COLUMN "secret" TEXT;
