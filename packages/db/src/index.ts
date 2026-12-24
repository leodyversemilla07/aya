import { all, and, not, optionalFilters, or } from '@prisma/orm-family-sql/orm-client';
import type { Contract, Models } from '../prisma/contract.d.ts';
import contractJson from '../prisma/contract.json' with { type: 'json' };
import { resolveDatabaseUrl } from './database-url.ts';
import { isPostgresProvider } from './filters.ts';

const databaseUrl = process.env.DATABASE_URL ?? 'file:./dev.db';
const isPostgres = isPostgresProvider(databaseUrl);

// Build a case-insensitive model name lookup from the contract roots.
const contractRoots = (contractJson as any).roots ?? {};
const modelNameMap: Record<string, string> = {};
for (const rootName of Object.keys(contractRoots)) {
  modelNameMap[rootName.toLowerCase()] = rootName;
}

// --- Lazy initialization ---------------------------------------------------
// Prisma 8 runtime modules are ESM-only and cannot be imported at the top
// level in CommonJS (jest). Everything is initialized on first access.

let sqliteClient: any = null;
let sqliteClientPromise: Promise<void> | null = null;

async function initSqliteClient(): Promise<void> {
  if (sqliteClient) return;
  if (sqliteClientPromise) {
    await sqliteClientPromise;
    return;
  }
  sqliteClientPromise = (async () => {
    const sqlite = (await import('@prisma/orm-sqlite/runtime')).default;
    const { contractFromJson: sqliteContractFromJson } = await import('@prisma/orm-sqlite/static');
    const contract = sqliteContractFromJson(contractJson as unknown as Contract);
    sqliteClient = sqlite({
      contract,
      path: resolveDatabaseUrl(databaseUrl),
    });
  })();
  await sqliteClientPromise;
}

let pgClientPromise: Promise<any> | null = null;

async function getPgClient(): Promise<any> {
  if (!pgClientPromise) {
    pgClientPromise = (async () => {
      const postgres = (await import('@prisma/orm-postgres/runtime')).default;
      const pg = (await import('@prisma/orm-postgres/static')) as {
        contractFromJson: <T extends Contract>(json: unknown) => T;
      };
      const pgJson = (await import('../prisma/contract.postgresql.json', {
        with: { type: 'json' },
      })) as { default: unknown };
      const contract = pg.contractFromJson<Contract>(pgJson.default);
      return postgres({ contract, url: databaseUrl });
    })();
  }
  return pgClientPromise;
}

async function getClient(): Promise<any> {
  if (isPostgres) return getPgClient();
  await initSqliteClient();
  return sqliteClient;
}

// --- Normalized model accessor ---------------------------------------------

function getOm(): any {
  return new Proxy(
    {},
    {
      get(_target, name: string) {
        return new Proxy(
          {},
          {
            get(_m, methodName: string) {
              return (...args: any[]) => {
                const c = getClient();
                if (typeof c.then === 'function') {
                  return c.then((client: any) => {
                    const orm = isPostgres ? (client.orm as any).public : client.orm;
                    const model = orm[name.toLowerCase()];
                    return model[methodName](...args);
                  });
                }
                const client = c as any;
                const orm = isPostgres ? client.orm.public : client.orm;
                const model = orm[name.toLowerCase()];
                return model[methodName](...args);
              };
            },
          },
        );
      },
    },
  );
}

export const orm = getOm();

/**
 * The Prisma 8 runtime client.
 *
 * A lazy proxy: property access triggers initialization of the underlying
 * client (SQLite or Postgres) and then forwards the request. This keeps the
 * module loadable in CommonJS (jest) because no Prisma 8 runtime is imported
 * at the top level.
 */
export const prisma = new Proxy(
  {},
  {
    get(_target, name: string) {
      if (name.toLowerCase() in PrismaModelNames) {
        // Return a model proxy: property access on it returns bound methods.
        return new Proxy(
          {},
          {
            get(_m, methodName: string) {
              return (...args: any[]) => {
                const c = getClient();
                if (typeof c.then === 'function') {
                  return c.then((client: any) => {
                    const orm = isPostgres ? (client.orm as any).public : client.orm;
                    const modelKey = modelNameMap[name.toLowerCase()];
                    if (!modelKey) throw new Error(`Unknown model: ${name}`);
                    let model = orm[modelKey];
                    if (!model) model = orm[name];
                    if (!model) model = orm[name.charAt(0).toUpperCase() + name.slice(1)];
                    if (!model) {
                      for (const rootName of Object.keys(contractRoots)) {
                        if (rootName.toLowerCase() === name.toLowerCase()) {
                          model = orm[rootName];
                          break;
                        }
                      }
                    }
                    if (!model) throw new Error(`Model "${name}" not found in ORM`);
                    const wrapped = wrapModel(model);
                    return wrapped[methodName](...args);
                  });
                }
                const client = c as any;
                const orm = isPostgres ? client.orm.public : client.orm;
                const modelKey = modelNameMap[name.toLowerCase()];
                if (!modelKey) throw new Error(`Unknown model: ${name}`);
                let model = orm[modelKey];
                if (!model) model = orm[name];
                if (!model) model = orm[name.charAt(0).toUpperCase() + name.slice(1)];
                if (!model) {
                  for (const rootName of Object.keys(contractRoots)) {
                    if (rootName.toLowerCase() === name.toLowerCase()) {
                      model = orm[rootName];
                      break;
                    }
                  }
                }
                if (!model) throw new Error(`Model "${name}" not found in ORM`);
                const wrapped = wrapModel(model);
                return wrapped[methodName](...args);
              };
            },
          },
        );
      }
      // Non-model property: map Prisma 7 special methods to Prisma 8 equivalents.
      if (name === '$executeRaw' || name === '$queryRaw') {
        return (...args: any[]) => {
          const [strings, ...values] = args;
          const run = async (client: any) => {
            const plan = client.raw.sql(strings, ...values);
            if (name === '$executeRaw') {
              const result = await client.execute(plan);
              return result.affectedRows;
            }
            return client.query(plan);
          };
          const c = getClient();
          if (typeof c.then === 'function') {
            return c.then(run);
          }
          return run(c as any);
        };
      }
      const mappedName: string = (() => {
        switch (name) {
          case '$transaction':
            return 'transaction';
          case '$disconnect':
            return 'close';
          default:
            return name;
        }
      })();
      return (...args: any[]) => {
        const c = getClient();
        if (typeof c.then === 'function') {
          return c.then((client: any) => client[mappedName](...args));
        }
        return (c as any)[mappedName](...args);
      };
    },
  },
) as any;

export {
  type CaseInsensitiveContainsFilter,
  containsIgnoreCase,
} from './filters.ts';
export type { Contract, Models };
export { all, and, isPostgresProvider, not, optionalFilters, or, prisma as db };

// Re-export model row types from the emitted contract for consumers.
export type AlertDelivery = Models.AlertDelivery;
export type Assignment = Models.Assignment;
export type AuditLog = Models.AuditLog;
export type Client = Models.Client;
export type Contact = Models.Contact;
export type Conversation = Models.Conversation;
export type Developer = Models.Developer;
export type Escalation = Models.Escalation;
export type EscalationChannel = Models.EscalationChannel;
export type EscalationPolicy = Models.EscalationPolicy;
export type EscalationPolicyTarget = Models.EscalationPolicyTarget;
export type Message = Models.Message;
export type Notification = Models.Notification;
export type NotificationRead = Models.NotificationRead;
export type Performance = Models.Performance;
export type Skill = Models.Skill;
export type StaffingAlert = Models.StaffingAlert;
export type User = Models.User;
export type WorkerLease = Models.WorkerLease;

const PrismaModelNames: Record<string, true> = {};
for (const rootName of Object.keys(contractRoots)) {
  PrismaModelNames[rootName.toLowerCase()] = true;
}

// ---------------------------------------------------------------------------
// Prisma 7 compatibility facade over the Prisma 8 ORM
// ---------------------------------------------------------------------------

/** Translates a Prisma 7-style `where` object into Prisma 8 predicate calls. */
function translateWhere(collection: any, where: Record<string, unknown>): any {
  let c: any = collection;
  for (const [key, value] of Object.entries(where ?? {})) {
    if (value === undefined || value === null) continue;
    const field = (c as any)[key];
    if (typeof field?.eq !== 'function') {
      if (key === 'AND') {
        const conds = Array.isArray(value) ? value : [value];
        c = c.where((_r: any, { and }: any) => and(...conds.map((w: any) => translateWhere(c, w))));
      } else if (key === 'OR') {
        const conds = Array.isArray(value) ? value : [value];
        c = c.where((_r: any, { or }: any) => or(...conds.map((w: any) => translateWhere(c, w))));
      } else if (key === 'NOT') {
        const conds = Array.isArray(value) ? value : [value];
        c = c.where((_r: any, { not }: any) => not(...conds.map((w: any) => translateWhere(c, w))));
      } else if (key === 'some' || key === 'every' || key === 'none') {
        const relKey = Object.keys(where).find((k) => k !== key)!;
        const rel = (c as any)[relKey];
        c = c.where((_r: any) => rel[key](translateWhere(rel, value as Record<string, unknown>)));
      }
      continue;
    }
    if (typeof value === 'object' && !Array.isArray(value)) {
      let pred: any = field;
      for (const [op, opValue] of Object.entries(value)) {
        if (op === 'gt') pred = pred.gt(opValue);
        else if (op === 'gte') pred = pred.gte(opValue);
        else if (op === 'lt') pred = pred.lt(opValue);
        else if (op === 'lte') pred = pred.lte(opValue);
        else if (op === 'in') pred = pred.in(opValue);
        else if (op === 'notIn') pred = pred.notIn ? pred.notIn(opValue) : pred.in(opValue);
        else if (op === 'not') pred = pred.neq(opValue);
        else if (op === 'contains') pred = pred.like(`%${opValue}%`);
      }
      c = c.where((_r: any) => pred);
    } else {
      c = c.where((_r: any) => field.eq(value));
    }
  }
  return c;
}

function applyOrderBy(collection: any, orderBy: any): any {
  if (Array.isArray(orderBy)) {
    let c: any = collection;
    for (const item of orderBy) {
      const entry = Object.entries(item)[0];
      if (!entry) continue;
      const [field, dir] = entry;
      c = c.orderBy((_r: any) =>
        dir === 'desc' ? (c as any)[field].desc() : (c as any)[field].asc(),
      );
    }
    return c;
  }
  const entry = Object.entries(orderBy)[0];
  if (!entry) return collection;
  const [field, dir] = entry;
  return collection.orderBy((_r: any) =>
    dir === 'desc' ? (collection as any)[field].desc() : (collection as any)[field].asc(),
  );
}

function applyInclude(collection: any, include: any): any {
  let c: any = collection;
  for (const [relation, config] of Object.entries(include ?? {})) {
    if (config === true) {
      c = c.include(relation, (rel: any) => rel);
    } else if (config && typeof config === 'object' && '_count' in config) {
      c = c.include(relation, (rel: any) => rel.count());
    } else if (config && typeof config === 'object') {
      const cfg = config as any;
      let branch: any = (rel: any) => rel;
      if (cfg.select) branch = (rel: any) => rel.select(...Object.keys(cfg.select));
      if (cfg.orderBy) branch = applyOrderBy(branch, cfg.orderBy);
      if (cfg.skip !== undefined) branch = (rel: any) => rel.offset(cfg.skip);
      if (cfg.take !== undefined) branch = (rel: any) => rel.limit(cfg.take);
      c = c.include(relation, branch);
    }
  }
  return c;
}

function translateCreateData(data: any): any {
  const result: any = {};
  for (const [key, value] of Object.entries(data)) {
    if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'object') {
      result[key] = (rel: any) => rel.create(value);
    } else if (value && typeof value === 'object' && 'create' in value) {
      result[key] = (rel: any) => rel.create(value.create);
    } else {
      result[key] = value;
    }
  }
  return result;
}

function translateUpdateData(data: any): any {
  return translateCreateData(data);
}

/** Builds a Prisma 7-compatible model wrapper around an ORM collection. */
function wrapModel(collection: any): any {
  return {
    findMany: async (args: any = {}) => {
      let c: any = collection;
      if (args.where) c = translateWhere(c, args.where);
      if (args.select) c = c.select(...Object.keys(args.select));
      if (args.orderBy) c = applyOrderBy(c, args.orderBy);
      if (args.skip !== undefined) c = c.offset(args.skip);
      if (args.take !== undefined) c = c.limit(args.take);
      if (args.include) c = applyInclude(c, args.include);
      return c.all();
    },
    findUnique: async (args: any = {}) => {
      let c: any = collection;
      if (args.where) c = translateWhere(c, args.where);
      return c.first();
    },
    findFirst: async (args: any = {}) => {
      let c: any = collection;
      if (args.where) c = translateWhere(c, args.where);
      if (args.orderBy) c = applyOrderBy(c, args.orderBy);
      return c.first();
    },
    findUniqueOrThrow: async (args: any = {}) => {
      const row = await wrapModel(collection).findUnique(args);
      if (!row) throw new Error('Record not found');
      return row;
    },
    findFirstOrThrow: async (args: any = {}) => {
      const row = await wrapModel(collection).findFirst(args);
      if (!row) throw new Error('Record not found');
      return row;
    },
    create: async (args: any = {}) => {
      return collection.create(translateCreateData(args.data));
    },
    createMany: async (args: any = {}) => {
      const rows = await collection.createAll(args.data);
      return { count: Array.isArray(rows) ? rows.length : 0 };
    },
    update: async (args: any = {}) => {
      let c: any = collection;
      if (args.where) c = translateWhere(c, args.where);
      return c.updateFirst(translateUpdateData(args.data));
    },
    updateMany: async (args: any = {}) => {
      let c: any = collection;
      if (args.where) c = translateWhere(c, args.where);
      else c = c.where(all());
      const count = await c.updateAndCount(translateUpdateData(args.data));
      return { count };
    },
    delete: async (args: any = {}) => {
      let c: any = collection;
      if (args.where) c = translateWhere(c, args.where);
      else c = c.where(all());
      return c.deleteFirst();
    },
    deleteMany: async () => {
      let c: any = collection;
      c = c.where(all());
      const count = await c.deleteAndCount();
      return { count };
    },
    count: async (args: any = {}) => {
      let c: any = collection;
      if (args.where) c = translateWhere(c, args.where);
      const result = await c.aggregate((agg: any) => ({ count: agg.count() }));
      return Number(result.count ?? 0);
    },
    groupBy: async (args: any = {}) => {
      let c: any = collection;
      if (args.where) c = translateWhere(c, args.where);
      c = c.groupBy(args.by);
      const rows = await c.aggregate((agg: any) => {
        const result: any = {};
        if (args._count) result._count = { _all: agg.count() };
        if (args._sum) {
          result._sum = {};
          for (const field of Object.keys(args._sum)) result._sum[field] = agg.sum(field);
        }
        return result;
      });
      return rows.map((row: any) => {
        const result: any = {};
        for (const field of args.by) result[field] = row[field];
        if (args._count) result._count = { _all: row._count?._all ?? 0 };
        if (args._sum) result._sum = {};
        if (args._sum) {
          for (const field of Object.keys(args._sum)) {
            result._sum![field] = row._sum?.[field] ?? 0;
          }
        }
        return result;
      });
    },
    aggregate: async (args: any = {}) => {
      let c: any = collection;
      if (args.where) c = translateWhere(c, args.where);
      return c.aggregate((agg: any) => {
        const result: any = {};
        if (args._sum) {
          result._sum = {};
          for (const field of Object.keys(args._sum)) result._sum[field] = agg.sum(field);
        }
        if (args._avg) {
          result._avg = {};
          for (const field of Object.keys(args._avg)) result._avg[field] = agg.avg(field);
        }
        if (args._min) {
          result._min = {};
          for (const field of Object.keys(args._min)) result._min[field] = agg.min(field);
        }
        if (args._max) {
          result._max = {};
          for (const field of Object.keys(args._max)) result._max[field] = agg.max(field);
        }
        if (args._count) result._count = { _all: agg.count() };
        return result;
      });
    },
    upsert: async (args: any = {}) => {
      return collection.upsert({
        create: args.create,
        update: args.update,
        conflictOn: args.where ? Object.keys(args.where) : undefined,
      });
    },
  };
}

// Prisma 7-compatible type namespace for consumers that import `type Prisma`.
export namespace Prisma {
  export type AnyRecord = Record<string, any>;
  export type TransactionClient = {
    [K in keyof typeof prisma]: K extends string
      ? (typeof prisma)[K] extends (...args: any[]) => any
        ? (typeof prisma)[K]
        : never
      : never;
  };
  export class PrismaClientKnownRequestError extends Error {
    readonly code: string;
    readonly meta?: unknown;
    constructor(message: string, code: string, meta?: unknown) {
      super(message);
      this.code = code;
      this.meta = meta;
    }
  }
  export enum TransactionIsolationLevel {
    Serializable = 'Serializable',
    ReadCommitted = 'ReadCommitted',
    RepeatableRead = 'RepeatableRead',
  }
  export type UserWhereInput = AnyRecord;
  export type UserInclude = AnyRecord;
  export type UserCreateInput = AnyRecord;
  export type UserUpdateInput = AnyRecord;
  export type UserGetPayload<_Args = any> = any;
  export type SessionWhereInput = AnyRecord;
  export type SessionCreateInput = AnyRecord;
  export type SessionUpdateInput = AnyRecord;
  export type SessionGetPayload<_Args = any> = any;
  export type AccountWhereInput = AnyRecord;
  export type AccountCreateInput = AnyRecord;
  export type AccountUpdateInput = AnyRecord;
  export type AccountGetPayload<_Args = any> = any;
  export type VerificationWhereInput = AnyRecord;
  export type VerificationCreateInput = AnyRecord;
  export type VerificationUpdateInput = AnyRecord;
  export type VerificationGetPayload<_Args = any> = any;
  export type DeveloperWhereInput = AnyRecord;
  export type DeveloperInclude = AnyRecord;
  export type DeveloperCreateInput = AnyRecord;
  export type DeveloperUpdateInput = AnyRecord;
  export type DeveloperGetPayload<_Args = any> = any;
  export type SkillWhereInput = AnyRecord;
  export type SkillCreateInput = AnyRecord;
  export type SkillUpdateInput = AnyRecord;
  export type SkillGetPayload<_Args = any> = any;
  export type ClientWhereInput = AnyRecord;
  export type ClientInclude = AnyRecord;
  export type ClientCreateInput = AnyRecord;
  export type ClientUpdateInput = AnyRecord;
  export type ClientGetPayload<_Args = any> = any;
  export type ContactWhereInput = AnyRecord;
  export type ContactCreateInput = AnyRecord;
  export type ContactUpdateInput = AnyRecord;
  export type ContactGetPayload<_Args = any> = any;
  export type AssignmentWhereInput = AnyRecord;
  export type AssignmentInclude = AnyRecord;
  export type AssignmentCreateInput = AnyRecord;
  export type AssignmentUpdateInput = AnyRecord;
  export type AssignmentGetPayload<_Args = any> = any;
  export type ContractWhereInput = AnyRecord;
  export type ContractInclude = AnyRecord;
  export type ContractCreateInput = AnyRecord;
  export type ContractUpdateInput = AnyRecord;
  export type ContractGetPayload<_Args = any> = any;
  export type PerformanceWhereInput = AnyRecord;
  export type PerformanceInclude = AnyRecord;
  export type PerformanceCreateInput = AnyRecord;
  export type PerformanceUpdateInput = AnyRecord;
  export type PerformanceGetPayload<_Args = any> = any;
  export type ConversationWhereInput = AnyRecord;
  export type ConversationInclude = AnyRecord;
  export type ConversationCreateInput = AnyRecord;
  export type ConversationUpdateInput = AnyRecord;
  export type ConversationGetPayload<_Args = any> = any;
  export type MessageWhereInput = AnyRecord;
  export type MessageCreateInput = AnyRecord;
  export type MessageUpdateInput = AnyRecord;
  export type MessageGetPayload<_Args = any> = any;
  export type ChatUsageWhereInput = AnyRecord;
  export type ChatUsageCreateInput = AnyRecord;
  export type ChatUsageUpdateInput = AnyRecord;
  export type ChatUsageGetPayload<_Args = any> = any;
  export type AuditLogWhereInput = AnyRecord;
  export type AuditLogCreateInput = AnyRecord;
  export type AuditLogUpdateInput = AnyRecord;
  export type AuditLogGetPayload<_Args = any> = any;
  export type StaffingAlertWhereInput = AnyRecord;
  export type StaffingAlertInclude = AnyRecord;
  export type StaffingAlertCreateInput = AnyRecord;
  export type StaffingAlertUpdateInput = AnyRecord;
  export type StaffingAlertGetPayload<_Args = any> = any;
  export type AlertDeliveryWhereInput = AnyRecord;
  export type AlertDeliveryInclude = AnyRecord;
  export type AlertDeliveryCreateInput = AnyRecord;
  export type AlertDeliveryUpdateInput = AnyRecord;
  export type AlertDeliveryGetPayload<_Args = any> = any;
  export type NotificationWhereInput = AnyRecord;
  export type NotificationInclude = AnyRecord;
  export type NotificationCreateInput = AnyRecord;
  export type NotificationUpdateInput = AnyRecord;
  export type NotificationGetPayload<_Args = any> = any;
  export type NotificationReadWhereInput = AnyRecord;
  export type NotificationReadCreateInput = AnyRecord;
  export type NotificationReadUpdateInput = AnyRecord;
  export type NotificationReadGetPayload<_Args = any> = any;
  export type WorkerLeaseWhereInput = AnyRecord;
  export type WorkerLeaseCreateInput = AnyRecord;
  export type WorkerLeaseUpdateInput = AnyRecord;
  export type WorkerLeaseGetPayload<_Args = any> = any;
  export type EscalationWhereInput = AnyRecord;
  export type EscalationInclude = AnyRecord;
  export type EscalationCreateInput = AnyRecord;
  export type EscalationUpdateInput = AnyRecord;
  export type EscalationGetPayload<_Args = any> = any;
  export type EscalationChannelWhereInput = AnyRecord;
  export type EscalationChannelCreateInput = AnyRecord;
  export type EscalationChannelUpdateInput = AnyRecord;
  export type EscalationChannelGetPayload<_Args = any> = any;
  export type EscalationPolicyWhereInput = AnyRecord;
  export type EscalationPolicyInclude = AnyRecord;
  export type EscalationPolicyCreateInput = AnyRecord;
  export type EscalationPolicyUpdateInput = AnyRecord;
  export type EscalationPolicyGetPayload<_Args = any> = any;
  export type EscalationPolicyTargetWhereInput = AnyRecord;
  export type EscalationPolicyTargetCreateInput = AnyRecord;
  export type EscalationPolicyTargetUpdateInput = AnyRecord;
  export type EscalationPolicyTargetGetPayload<_Args = any> = any;
}
