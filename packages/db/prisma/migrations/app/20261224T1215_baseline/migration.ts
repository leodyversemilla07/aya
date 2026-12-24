#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/9e1dd42fb1397ea588d7727166978f335c4d27d509d99eb8644aaefd5867f7f6/contract';
import endContract from '../../snapshots/9e1dd42fb1397ea588d7727166978f335c4d27d509d99eb8644aaefd5867f7f6/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  foreignKey,
  lit,
  primaryKey,
  sql,
  unique,
} from '@prisma/orm-sqlite/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        table: 'AlertDelivery',
        columns: [
          col('alertId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('attemptCount', 'INTEGER', {
            notNull: true,
            default: lit('0'),
            codecRef: { codecId: 'sqlite/integer@1' },
          }),
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('deliveredAt', 'TEXT', { codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('destination', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('event', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('lastError', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('nextAttemptAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('responseStatus', 'INTEGER', { codecRef: { codecId: 'sqlite/integer@1' } }),
          col('secret', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('snapshot', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('status', 'TEXT', {
            notNull: true,
            default: lit('pending'),
            codecRef: { codecId: 'sqlite/text@1' },
          }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          foreignKey(['alertId'], 'StaffingAlert', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'Assignment',
        columns: [
          col('clientId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('developerId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('endDate', 'TEXT', { codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('githubRepoUrl', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('jiraBoardUrl', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('projectName', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('startDate', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('status', 'TEXT', {
            notNull: true,
            default: lit('active'),
            codecRef: { codecId: 'sqlite/text@1' },
          }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          foreignKey(['clientId'], 'Client', ['id'], { onDelete: 'cascade' }),
          foreignKey(['developerId'], 'Developer', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'AuditLog',
        columns: [
          col('action', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('actorId', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('actorKey', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('actorName', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('actorType', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('afterState', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('beforeState', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('entityId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('entityType', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('requestId', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          foreignKey(['actorId'], 'user', ['id'], { onDelete: 'setNull' }),
        ],
      }),
      this.createTable({
        table: 'ChatUsage',
        columns: [
          col('count', 'INTEGER', {
            notNull: true,
            default: lit('0'),
            codecRef: { codecId: 'sqlite/integer@1' },
          }),
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('day', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('subject', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
        ],
        constraints: [primaryKey(['id']), unique(['subject', 'day'])],
      }),
      this.createTable({
        table: 'Client',
        columns: [
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('industry', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('logoUrl', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('name', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
        ],
        constraints: [primaryKey(['id']), unique(['name'])],
      }),
      this.createTable({
        table: 'Contact',
        columns: [
          col('clientId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('email', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('name', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('phone', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('role', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          unique(['email']),
          foreignKey(['clientId'], 'Client', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'Contract',
        columns: [
          col('billingRate', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/decimal@1' } }),
          col('clientId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('developerId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('endDate', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('startDate', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('status', 'TEXT', {
            notNull: true,
            default: lit('active'),
            codecRef: { codecId: 'sqlite/text@1' },
          }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          foreignKey(['clientId'], 'Client', ['id'], { onDelete: 'cascade' }),
          foreignKey(['developerId'], 'Developer', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'Conversation',
        columns: [
          col('accessSubject', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('title', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('userId', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          foreignKey(['userId'], 'user', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'Developer',
        columns: [
          col('avatarUrl', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('benchSince', 'TEXT', { codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('email', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('name', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('role', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('seniority', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
        ],
        constraints: [primaryKey(['id']), unique(['email'])],
      }),
      this.createTable({
        table: 'Escalation',
        columns: [
          col('alertId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('channelId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('escalatedAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('policyId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          unique(['policyId', 'channelId', 'alertId']),
          foreignKey(['alertId'], 'StaffingAlert', ['id'], { onDelete: 'cascade' }),
          foreignKey(['channelId'], 'EscalationChannel', ['id'], { onDelete: 'cascade' }),
          foreignKey(['policyId'], 'EscalationPolicy', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'EscalationChannel',
        columns: [
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('enabled', 'INTEGER', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'sqlite/boolean@1' },
          }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('name', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('webhookSecret', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('webhookUrl', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
        ],
        constraints: [primaryKey(['id']), unique(['name'])],
      }),
      this.createTable({
        table: 'EscalationPolicy',
        columns: [
          col('alertType', 'TEXT', {
            notNull: true,
            default: lit('all'),
            codecRef: { codecId: 'sqlite/text@1' },
          }),
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('enabled', 'INTEGER', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'sqlite/boolean@1' },
          }),
          col('escalateAfterMinutes', 'INTEGER', {
            notNull: true,
            default: lit('60'),
            codecRef: { codecId: 'sqlite/integer@1' },
          }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('minSeverity', 'TEXT', {
            notNull: true,
            default: lit('medium'),
            codecRef: { codecId: 'sqlite/text@1' },
          }),
          col('name', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('repeatMinutes', 'INTEGER', {
            notNull: true,
            default: lit('0'),
            codecRef: { codecId: 'sqlite/integer@1' },
          }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
        ],
        constraints: [primaryKey(['id']), unique(['name'])],
      }),
      this.createTable({
        table: 'EscalationPolicyTarget',
        columns: [
          col('channelId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('policyId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
        ],
        constraints: [
          primaryKey(['policyId', 'channelId']),
          foreignKey(['channelId'], 'EscalationChannel', ['id'], { onDelete: 'cascade' }),
          foreignKey(['policyId'], 'EscalationPolicy', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'Message',
        columns: [
          col('content', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('conversationId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('role', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('toolCallId', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('toolCalls', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          foreignKey(['conversationId'], 'Conversation', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'Notification',
        columns: [
          col('alertId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('deliveryId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('event', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('message', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('severity', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('title', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          unique(['deliveryId']),
          foreignKey(['alertId'], 'StaffingAlert', ['id'], { onDelete: 'cascade' }),
          foreignKey(['deliveryId'], 'AlertDelivery', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'NotificationRead',
        columns: [
          col('notificationId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('readAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('userId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
        ],
        constraints: [
          primaryKey(['notificationId', 'userId']),
          foreignKey(['notificationId'], 'Notification', ['id'], { onDelete: 'cascade' }),
          foreignKey(['userId'], 'user', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'Performance',
        columns: [
          col('clientRating', 'REAL', { codecRef: { codecId: 'sqlite/real@1' } }),
          col('codeQuality', 'REAL', { notNull: true, codecRef: { codecId: 'sqlite/real@1' } }),
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('developerId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('notes', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('period', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('prMergeTime', 'REAL', { notNull: true, codecRef: { codecId: 'sqlite/real@1' } }),
          col('velocity', 'REAL', { notNull: true, codecRef: { codecId: 'sqlite/real@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          unique(['developerId', 'period']),
          foreignKey(['developerId'], 'Developer', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'Skill',
        columns: [
          col('developerId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('level', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('name', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('yearsExp', 'INTEGER', { notNull: true, codecRef: { codecId: 'sqlite/integer@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          unique(['developerId', 'name']),
          foreignKey(['developerId'], 'Developer', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'StaffingAlert',
        columns: [
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('data', 'TEXT', {
            notNull: true,
            default: lit('{}'),
            codecRef: { codecId: 'sqlite/text@1' },
          }),
          col('entityId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('entityType', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('fingerprint', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('firstSeenAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('lastEventAt', 'TEXT', { codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('lastSeenAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('message', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('resolvedAt', 'TEXT', { codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('severity', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('status', 'TEXT', {
            notNull: true,
            default: lit('open'),
            codecRef: { codecId: 'sqlite/text@1' },
          }),
          col('type', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
        ],
        constraints: [primaryKey(['id']), unique(['fingerprint'])],
      }),
      this.createTable({
        table: 'WorkerLease',
        columns: [
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('expiresAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('lastDurationMs', 'INTEGER', { codecRef: { codecId: 'sqlite/integer@1' } }),
          col('lastError', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('lastRunAt', 'TEXT', { codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('lastScanDurationMs', 'INTEGER', { codecRef: { codecId: 'sqlite/integer@1' } }),
          col('lastSuccessAt', 'TEXT', { codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('name', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('ownerId', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('runCount', 'INTEGER', {
            notNull: true,
            default: lit('0'),
            codecRef: { codecId: 'sqlite/integer@1' },
          }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
        ],
        constraints: [primaryKey(['name'])],
      }),
      this.createTable({
        table: 'account',
        columns: [
          col('accessToken', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('accessTokenExpiresAt', 'TEXT', { codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('accountId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('idToken', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('password', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('providerId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('refreshToken', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('refreshTokenExpiresAt', 'TEXT', { codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('scope', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('userId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          foreignKey(['userId'], 'user', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'session',
        columns: [
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('expiresAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('ipAddress', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('token', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('userAgent', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('userId', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          unique(['token']),
          foreignKey(['userId'], 'user', ['id'], { onDelete: 'cascade' }),
        ],
      }),
      this.createTable({
        table: 'user',
        columns: [
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('email', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('emailVerified', 'INTEGER', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'sqlite/boolean@1' },
          }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('image', 'TEXT', { codecRef: { codecId: 'sqlite/text@1' } }),
          col('name', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('role', 'TEXT', {
            notNull: true,
            default: lit('viewer'),
            codecRef: { codecId: 'sqlite/text@1' },
          }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
        ],
        constraints: [primaryKey(['id']), unique(['email'])],
      }),
      this.createTable({
        table: 'verification',
        columns: [
          col('createdAt', 'TEXT', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'sqlite/datetime@1' },
          }),
          col('expiresAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('id', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('identifier', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
          col('updatedAt', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/datetime@1' } }),
          col('value', 'TEXT', { notNull: true, codecRef: { codecId: 'sqlite/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        table: 'AlertDelivery',
        index: 'AlertDelivery_alertId_createdAt_idx_4186c4ee',
        columns: ['alertId', 'createdAt'],
      }),
      this.createIndex({
        table: 'AlertDelivery',
        index: 'AlertDelivery_alertId_idx_7e6f67f2',
        columns: ['alertId'],
      }),
      this.createIndex({
        table: 'AlertDelivery',
        index: 'AlertDelivery_status_nextAttemptAt_idx_8ba20615',
        columns: ['status', 'nextAttemptAt'],
      }),
      this.createIndex({
        table: 'Assignment',
        index: 'Assignment_clientId_idx_153a9a49',
        columns: ['clientId'],
      }),
      this.createIndex({
        table: 'Assignment',
        index: 'Assignment_clientId_status_idx_a85608f5',
        columns: ['clientId', 'status'],
      }),
      this.createIndex({
        table: 'Assignment',
        index: 'Assignment_developerId_idx_656c5b34',
        columns: ['developerId'],
      }),
      this.createIndex({
        table: 'Assignment',
        index: 'Assignment_developerId_status_idx_d051443b',
        columns: ['developerId', 'status'],
      }),
      this.createIndex({
        table: 'Assignment',
        index: 'Assignment_status_endDate_idx_8842a65b',
        columns: ['status', 'endDate'],
      }),
      this.createIndex({
        table: 'AuditLog',
        index: 'AuditLog_action_idx_cd0d2116',
        columns: ['action'],
      }),
      this.createIndex({
        table: 'AuditLog',
        index: 'AuditLog_actorId_createdAt_idx_0e9f1adf',
        columns: ['actorId', 'createdAt'],
      }),
      this.createIndex({
        table: 'AuditLog',
        index: 'AuditLog_actorId_idx_a58f6b4b',
        columns: ['actorId'],
      }),
      this.createIndex({
        table: 'AuditLog',
        index: 'AuditLog_createdAt_idx_9575dbd7',
        columns: ['createdAt'],
      }),
      this.createIndex({
        table: 'AuditLog',
        index: 'AuditLog_entityType_entityId_idx_ea0fa809',
        columns: ['entityType', 'entityId'],
      }),
      this.createIndex({
        table: 'ChatUsage',
        index: 'ChatUsage_day_idx_930fcf9b',
        columns: ['day'],
      }),
      this.createIndex({
        table: 'Client',
        index: 'Client_industry_idx_3b2d9ac8',
        columns: ['industry'],
      }),
      this.createIndex({
        table: 'Contact',
        index: 'Contact_clientId_idx_153a9a49',
        columns: ['clientId'],
      }),
      this.createIndex({
        table: 'Contract',
        index: 'Contract_clientId_idx_153a9a49',
        columns: ['clientId'],
      }),
      this.createIndex({
        table: 'Contract',
        index: 'Contract_clientId_status_idx_a85608f5',
        columns: ['clientId', 'status'],
      }),
      this.createIndex({
        table: 'Contract',
        index: 'Contract_developerId_idx_656c5b34',
        columns: ['developerId'],
      }),
      this.createIndex({
        table: 'Contract',
        index: 'Contract_developerId_status_idx_d051443b',
        columns: ['developerId', 'status'],
      }),
      this.createIndex({
        table: 'Contract',
        index: 'Contract_status_endDate_idx_8842a65b',
        columns: ['status', 'endDate'],
      }),
      this.createIndex({
        table: 'Conversation',
        index: 'Conversation_accessSubject_idx_7f66d81d',
        columns: ['accessSubject'],
      }),
      this.createIndex({
        table: 'Conversation',
        index: 'Conversation_updatedAt_idx_8c508b31',
        columns: ['updatedAt'],
      }),
      this.createIndex({
        table: 'Conversation',
        index: 'Conversation_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        table: 'Developer',
        index: 'Developer_benchSince_idx_846c95f0',
        columns: ['benchSince'],
      }),
      this.createIndex({
        table: 'Developer',
        index: 'Developer_name_idx_ce87e6ba',
        columns: ['name'],
      }),
      this.createIndex({
        table: 'Developer',
        index: 'Developer_seniority_idx_79fd7107',
        columns: ['seniority'],
      }),
      this.createIndex({
        table: 'Escalation',
        index: 'Escalation_alertId_idx_7e6f67f2',
        columns: ['alertId'],
      }),
      this.createIndex({
        table: 'Escalation',
        index: 'Escalation_channelId_idx_166d3598',
        columns: ['channelId'],
      }),
      this.createIndex({
        table: 'Escalation',
        index: 'Escalation_policyId_idx_17c369b7',
        columns: ['policyId'],
      }),
      this.createIndex({
        table: 'EscalationPolicyTarget',
        index: 'EscalationPolicyTarget_channelId_idx_166d3598',
        columns: ['channelId'],
      }),
      this.createIndex({
        table: 'EscalationPolicyTarget',
        index: 'EscalationPolicyTarget_policyId_idx_17c369b7',
        columns: ['policyId'],
      }),
      this.createIndex({
        table: 'Message',
        index: 'Message_conversationId_createdAt_idx_44d4ac61',
        columns: ['conversationId', 'createdAt'],
      }),
      this.createIndex({
        table: 'Message',
        index: 'Message_conversationId_idx_669215a6',
        columns: ['conversationId'],
      }),
      this.createIndex({ table: 'Message', index: 'Message_role_idx_2c1ddf83', columns: ['role'] }),
      this.createIndex({
        table: 'Notification',
        index: 'Notification_alertId_idx_7e6f67f2',
        columns: ['alertId'],
      }),
      this.createIndex({
        table: 'Notification',
        index: 'Notification_createdAt_idx_9575dbd7',
        columns: ['createdAt'],
      }),
      this.createIndex({
        table: 'Notification',
        index: 'Notification_severity_createdAt_idx_a0fd2e7d',
        columns: ['severity', 'createdAt'],
      }),
      this.createIndex({
        table: 'NotificationRead',
        index: 'NotificationRead_notificationId_idx_adfe2654',
        columns: ['notificationId'],
      }),
      this.createIndex({
        table: 'NotificationRead',
        index: 'NotificationRead_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        table: 'NotificationRead',
        index: 'NotificationRead_userId_readAt_idx_8bd92969',
        columns: ['userId', 'readAt'],
      }),
      this.createIndex({
        table: 'Performance',
        index: 'Performance_createdAt_idx_9575dbd7',
        columns: ['createdAt'],
      }),
      this.createIndex({
        table: 'Performance',
        index: 'Performance_developerId_idx_656c5b34',
        columns: ['developerId'],
      }),
      this.createIndex({
        table: 'Performance',
        index: 'Performance_period_idx_a9ce6357',
        columns: ['period'],
      }),
      this.createIndex({
        table: 'Skill',
        index: 'Skill_developerId_idx_656c5b34',
        columns: ['developerId'],
      }),
      this.createIndex({ table: 'Skill', index: 'Skill_name_idx_ce87e6ba', columns: ['name'] }),
      this.createIndex({
        table: 'StaffingAlert',
        index: 'StaffingAlert_entityType_entityId_idx_ea0fa809',
        columns: ['entityType', 'entityId'],
      }),
      this.createIndex({
        table: 'StaffingAlert',
        index: 'StaffingAlert_status_lastSeenAt_idx_2807638d',
        columns: ['status', 'lastSeenAt'],
      }),
      this.createIndex({
        table: 'StaffingAlert',
        index: 'StaffingAlert_type_severity_idx_95226a27',
        columns: ['type', 'severity'],
      }),
      this.createIndex({
        table: 'WorkerLease',
        index: 'WorkerLease_expiresAt_idx_6b6b8c10',
        columns: ['expiresAt'],
      }),
      this.createIndex({
        table: 'account',
        index: 'account_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        table: 'session',
        index: 'session_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        table: 'verification',
        index: 'verification_identifier_idx_79a0dbb3',
        columns: ['identifier'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
