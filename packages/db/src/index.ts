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
        return (strings: TemplateStringsArray, ...values: unknown[]) => {
          const run = (client: any) => runRaw(client, name, strings, values);
          const c = getClient();
          return typeof c.then === 'function' ? c.then(run) : run(c);
        };
      }
      if (name === '$transaction') {
        return (fn: any, options?: any) => {
          const run = (client: any) => {
            if (typeof fn !== 'function') return Promise.all(fn);
            return client.transaction(
              async (tx: any) => fn(facadeFor(tx)),
              transactionOptions(options),
            );
          };
          const c = getClient();
          return typeof c.then === 'function' ? c.then(run) : run(c);
        };
      }
      const mappedName = name === '$disconnect' ? 'close' : name;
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

export { decimalValue } from './decimal.ts';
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

function ormOf(handle: any): any {
  const orm = handle?.orm;
  if (isPostgres && orm?.public) return orm.public;
  return orm;
}

function resolveModel(orm: any, name: string): any {
  const modelKey = modelNameMap[name.toLowerCase()];
  if (!modelKey) throw new Error(`Unknown model: ${name}`);
  let model = orm?.[modelKey];
  if (!model) model = orm?.[name];
  if (!model) model = orm?.[name.charAt(0).toUpperCase() + name.slice(1)];
  if (!model && orm) {
    for (const rootName of Object.keys(contractRoots)) {
      if (rootName.toLowerCase() === name.toLowerCase()) {
        model = orm[rootName];
        break;
      }
    }
  }
  if (!model) throw new Error(`Model "${name}" not found in ORM`);
  return model;
}

function transactionOptions(options: any): any {
  if (!options || typeof options !== 'object') return undefined;
  const mapped: { isolationLevel?: string; timeout?: number } = {};
  if (options.isolationLevel) mapped.isolationLevel = options.isolationLevel;
  if (options.timeout != null) mapped.timeout = options.timeout;
  return Object.keys(mapped).length > 0 ? mapped : undefined;
}

/** Prisma 7-shaped client over a Prisma 8 client or transaction. */
function facadeFor(handle: any): any {
  return new Proxy(
    {},
    {
      get(_target, name: string | symbol) {
        if (typeof name !== 'string') return undefined;
        if (name.toLowerCase() in PrismaModelNames) {
          return new Proxy(
            {},
            {
              get(_model, methodName: string | symbol) {
                if (typeof methodName !== 'string') return undefined;
                return (...args: any[]) => {
                  const model = resolveModel(ormOf(handle), name);
                  return wrapModel(model)[methodName](...args);
                };
              },
            },
          );
        }
        if (name === '$transaction') {
          return (fn: any, options?: any) => {
            if (typeof fn !== 'function') return Promise.all(fn);
            return handle.transaction(
              async (tx: any) => fn(facadeFor(tx)),
              transactionOptions(options),
            );
          };
        }
        if (name === '$executeRaw' || name === '$queryRaw') {
          return (strings: TemplateStringsArray, ...values: unknown[]) =>
            runRaw(handle, name, strings, values);
        }
        if (name === '$disconnect') return (...args: any[]) => handle.close?.(...args);
        const value = handle[name];
        return typeof value === 'function' ? value.bind(handle) : value;
      },
    },
  );
}

// ---------------------------------------------------------------------------
// Prisma 7 compatibility facade over the Prisma 8 ORM
// ---------------------------------------------------------------------------

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date)
  );
}

function combineConditions(parts: any[]): any {
  const present = parts.filter((part) => part != null);
  if (present.length === 0) return undefined;
  if (present.length === 1) return present[0];
  return and(...present);
}

function conditionsFor(row: any, where: Record<string, unknown> | undefined): any[] {
  const parts: any[] = [];
  for (const [key, value] of Object.entries(where ?? {})) {
    if (value === undefined) continue;
    const condition = conditionFor(row, key, value);
    if (condition) parts.push(condition);
  }
  return parts;
}

function conditionFor(row: any, key: string, value: unknown): any {
  if (key === 'AND') {
    const items = Array.isArray(value) ? value : [value];
    return combineConditions(items.map((item) => combineConditions(conditionsFor(row, item))));
  }
  if (key === 'OR') {
    const items = Array.isArray(value) ? value : [value];
    const branches = items.map((item) => combineConditions(conditionsFor(row, item)) ?? all());
    return branches.length === 1 ? branches[0] : or(...branches);
  }
  if (key === 'NOT') {
    const items = Array.isArray(value) ? value : [value];
    const inner = combineConditions(
      items.map((item) =>
        isPlainObject(item) ? combineConditions(conditionsFor(row, item)) : undefined,
      ),
    );
    return inner ? not(inner) : undefined;
  }

  let field: any;
  try {
    field = row[key];
  } catch {
    return undefined;
  }
  if (!field) return undefined;
  if (typeof field.some === 'function' && typeof field.eq !== 'function') {
    return relationCondition(field, value);
  }
  if (value === null) return typeof field.isNull === 'function' ? field.isNull() : undefined;
  if (!isPlainObject(value)) return typeof field.eq === 'function' ? field.eq(value) : undefined;
  return operatorCondition(field, value);
}

function relationMode(field: any, mode: 'some' | 'every' | 'none', nested: unknown): any {
  if (nested === null) return mode === 'some' ? field.none() : field.some();
  if (!isPlainObject(nested)) return field[mode]();
  const defined = Object.values(nested).some((item) => item !== undefined);
  if (!defined) return field[mode]();
  return field[mode]((row: any) => combineConditions(conditionsFor(row, nested)) ?? all());
}

function relationCondition(field: any, value: unknown): any {
  if (!isPlainObject(value)) return undefined;
  const parts: any[] = [];
  const shorthand: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(value)) {
    if (nested === undefined) continue;
    if (key === 'some' || key === 'is') parts.push(relationMode(field, 'some', nested));
    else if (key === 'every') parts.push(relationMode(field, 'every', nested));
    else if (key === 'none' || key === 'isNot') parts.push(relationMode(field, 'none', nested));
    else shorthand[key] = nested;
  }
  if (Object.keys(shorthand).length > 0) parts.push(relationMode(field, 'some', shorthand));
  return combineConditions(parts);
}

function notCondition(field: any, value: unknown): any {
  if (value === null) {
    return typeof field.isNotNull === 'function' ? field.isNotNull() : not(field.isNull());
  }
  if (!isPlainObject(value)) return field.neq(value);
  const inner = operatorCondition(field, value);
  return inner ? not(inner) : undefined;
}

function operatorCondition(field: any, value: Record<string, unknown>): any {
  const parts: any[] = [];
  if ('equals' in value && value.equals !== undefined) {
    parts.push(value.equals === null ? field.isNull() : field.eq(value.equals));
  }
  if ('not' in value && value.not !== undefined) parts.push(notCondition(field, value.not));
  if (value.in !== undefined) parts.push(field.in(value.in));
  if (value.notIn !== undefined) {
    parts.push(
      typeof field.notIn === 'function' ? field.notIn(value.notIn) : not(field.in(value.notIn)),
    );
  }
  if (value.lt !== undefined) parts.push(field.lt(value.lt));
  if (value.lte !== undefined) parts.push(field.lte(value.lte));
  if (value.gt !== undefined) parts.push(field.gt(value.gt));
  if (value.gte !== undefined) parts.push(field.gte(value.gte));
  if (typeof value.contains === 'string') parts.push(field.like(`%${value.contains}%`));
  if (typeof value.startsWith === 'string') parts.push(field.like(`${value.startsWith}%`));
  if (typeof value.endsWith === 'string') parts.push(field.like(`%${value.endsWith}%`));
  if (typeof value.pattern === 'string') {
    parts.push(
      isPostgres && typeof field.ilike === 'function'
        ? field.ilike(value.pattern)
        : field.like(value.pattern),
    );
  }
  return combineConditions(parts);
}

function isCompoundUnique(key: string, value: unknown): value is Record<string, unknown> {
  if (!isPlainObject(value)) return false;
  const fields = Object.keys(value);
  return fields.length > 1 && fields.join('_') === key;
}

/** Expands Prisma 7 compound unique keys such as `subject_day` into their fields. */
function expandWhere(where: any): any {
  if (Array.isArray(where)) return where.map(expandWhere);
  if (!isPlainObject(where)) return where;
  const expanded: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(where)) {
    if (isCompoundUnique(key, value)) Object.assign(expanded, value);
    else if (key === 'AND' || key === 'OR' || key === 'NOT') expanded[key] = expandWhere(value);
    else expanded[key] = value;
  }
  return expanded;
}

function conflictFields(where: Record<string, unknown> | undefined): string[] {
  const fields: string[] = [];
  for (const [key, value] of Object.entries(where ?? {})) {
    if (isCompoundUnique(key, value)) fields.push(...Object.keys(value));
    else fields.push(key);
  }
  return fields;
}

function splitAtomic(data: Record<string, unknown>): {
  plain: Record<string, unknown>;
  atomic: Array<[string, number]>;
} {
  const plain: Record<string, unknown> = {};
  const atomic: Array<[string, number]> = [];
  for (const [key, value] of Object.entries(data)) {
    if (isPlainObject(value) && ('increment' in value || 'decrement' in value)) {
      const delta = 'increment' in value ? Number(value.increment) : -Number(value.decrement);
      atomic.push([key, delta]);
    } else {
      plain[key] = value;
    }
  }
  return { plain, atomic };
}

function isUniqueConflict(error: unknown): boolean {
  return /unique|duplicate key/i.test(error instanceof Error ? error.message : String(error));
}

function rawValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  return value;
}

function runRaw(
  handle: any,
  kind: '$executeRaw' | '$queryRaw',
  strings: TemplateStringsArray,
  values: unknown[],
) {
  const statement = handle.raw.sql(strings, ...values.map(rawValue));
  if (kind === '$executeRaw') {
    return handle
      .execute(statement.affectedCount().build())
      .then((result: any) => result.affectedRows ?? result);
  }
  return handle.query(statement.returnsRow({ value: 'text' }).build());
}

/** Translates a Prisma 7-style `where` object into Prisma 8 predicate calls. */
function translateWhere(collection: any, where: Record<string, unknown>): any {
  const expanded = expandWhere(where);
  if (!expanded || Object.values(expanded).every((value) => value === undefined)) return collection;
  return collection.where((row: any) => combineConditions(conditionsFor(row, expanded)) ?? all());
}

function applyOrderBy(collection: any, orderBy: any): any {
  if (orderBy == null) return collection;
  if (Array.isArray(orderBy)) {
    let c: any = collection;
    for (const item of orderBy) {
      c = applyOrderBy(c, item);
    }
    return c;
  }
  let c: any = collection;
  for (const [field, dir] of Object.entries(orderBy)) {
    c = c.orderBy((row: any) => (dir === 'desc' ? row[field].desc() : row[field].asc()));
  }
  return c;
}

function applySelect(collection: any, select: Record<string, unknown>): any {
  const scalars = Object.entries(select)
    .filter(([, value]) => value === true)
    .map(([key]) => key);
  const nested: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(select)) {
    if (value && typeof value === 'object') nested[key] = value;
  }
  let c: any = collection;
  if (scalars.length > 0) c = c.select(...scalars);
  if (Object.keys(nested).length > 0) c = applyInclude(c, nested);
  return c;
}

function refineIncluded(rel: any, config: any): any {
  let branch = rel;
  if (config.where) branch = translateWhere(branch, config.where);
  if (config.select && typeof config.select === 'object')
    branch = applySelect(branch, config.select);
  if (config.orderBy) branch = applyOrderBy(branch, config.orderBy);
  if (config.skip !== undefined) branch = branch.offset(config.skip);
  if (config.take !== undefined) branch = branch.limit(config.take);
  if (config.include) branch = applyInclude(branch, config.include);
  return branch;
}

function applyInclude(collection: any, include: any): any {
  let c: any = collection;
  for (const [relation, config] of Object.entries(include ?? {})) {
    if (!config || relation === '_count') continue;
    if (config === true) {
      c = c.include(relation);
      continue;
    }
    if (typeof config !== 'object') continue;
    c = c.include(relation, (rel: any) => refineIncluded(rel, config));
  }
  return c;
}

function translateCreateData(data: any): any {
  const result: any = {};
  for (const [key, value] of Object.entries(data ?? {})) {
    if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'object') {
      result[key] = (rel: any) => rel.create(value);
    } else if (value && typeof value === 'object' && !Array.isArray(value) && 'create' in value) {
      const nested = (value as { create: unknown }).create;
      if (Array.isArray(nested) && nested.length === 0) continue;
      result[key] = (rel: any) => rel.create(nested);
    } else if (value && typeof value === 'object' && !Array.isArray(value) && 'connect' in value) {
      result[key] = (rel: any) => rel.connect((value as { connect: unknown }).connect);
    } else {
      result[key] = value;
    }
  }
  return result;
}

function translateUpdateData(data: any): any {
  return translateCreateData(data);
}

async function attachCounts(collection: any, rows: any[], countSelect: any): Promise<void> {
  const relations = Object.entries(countSelect?.select ?? {})
    .filter(([, enabled]) => enabled)
    .map(([relation]) => relation);
  if (relations.length === 0) return;
  for (const row of rows) {
    if (!row || row.id == null) continue;
    row._count = row._count ?? {};
    for (const relation of relations) {
      const counted = await collection
        .where((record: any) => record.id.eq(row.id))
        .include(relation, (rel: any) => rel.count())
        .first();
      row._count[relation] = Number(counted?.[relation] ?? 0);
    }
  }
}

async function readRows(collection: any, args: any, terminal: 'all' | 'first') {
  let c: any = collection;
  if (args.where) c = translateWhere(c, args.where);
  if (args.select) c = applySelect(c, args.select);
  if (args.orderBy) c = applyOrderBy(c, args.orderBy);
  if (args.skip !== undefined) c = c.offset(args.skip);
  if (args.take !== undefined) c = c.limit(args.take);
  if (args.include) c = applyInclude(c, args.include);
  const result = terminal === 'all' ? await c.all() : await c.first();
  const rows = terminal === 'all' ? result : result ? [result] : [];
  if (args.include?._count) await attachCounts(collection, rows, args.include._count);
  return terminal === 'all' ? rows : (rows[0] ?? null);
}

async function readBack(collection: any, row: any, args: any) {
  if (!row || row.id == null || (!args.include && !args.select)) return row;
  return wrapModel(collection).findUnique({
    where: { id: row.id },
    include: args.include,
    select: args.select,
  });
}

function aggregateSpecs(
  args: any,
): Array<{ alias: string; bucket: string; field: string; op: string }> {
  const specs: Array<{ alias: string; bucket: string; field: string; op: string }> = [];
  if (args._count)
    specs.push({ alias: 'count__all', bucket: '_count', field: '_all', op: 'count' });
  for (const [bucket, op] of [
    ['_sum', 'sum'],
    ['_avg', 'avg'],
    ['_min', 'min'],
    ['_max', 'max'],
  ] as const) {
    for (const [field, enabled] of Object.entries(args[bucket] ?? {})) {
      if (enabled) specs.push({ alias: `${op}__${field}`, bucket, field, op });
    }
  }
  return specs;
}

function reshapeAggregate(row: any, specs: ReturnType<typeof aggregateSpecs>) {
  const result: any = {};
  for (const spec of specs) {
    result[spec.bucket] ??= {};
    result[spec.bucket][spec.field] = row?.[spec.alias] ?? 0;
  }
  return result;
}

async function runAggregate(collection: any, args: any) {
  const specs = aggregateSpecs(args);
  const row = await collection.aggregate((agg: any) => {
    const spec: Record<string, unknown> = {};
    for (const item of specs) {
      spec[item.alias] = item.op === 'count' ? agg.count() : agg[item.op](item.field);
    }
    return spec;
  });
  return reshapeAggregate(row, specs);
}

async function writeWithAtomic(collection: any, where: any, data: any, many: boolean) {
  const translated = translateUpdateData(data);
  const { plain, atomic } = splitAtomic(translated);
  if (atomic.length === 0) {
    const c: any = where ? translateWhere(collection, where) : collection.where(all());
    if (many) {
      const count = await c.updateAndCount(plain);
      return { count };
    }
    return c.updateFirst(plain);
  }

  const matches = await wrapModel(collection).findMany({ where });
  if (matches.length === 0) return many ? { count: 0 } : null;
  let count = 0;
  let last: any = null;
  for (const match of matches) {
    const next = { ...plain };
    for (const [field, delta] of atomic) next[field] = Number(match[field] ?? 0) + delta;
    const identity = match.id != null ? { id: match.id } : { name: match.name };
    // Keep the original predicate so a concurrent claim updates zero rows.
    const claimWhere = where ? { AND: [where, identity] } : identity;
    const targeted = translateWhere(collection, claimWhere);
    if (many) {
      count += Number(await targeted.updateAndCount(next));
    } else {
      last = await targeted.updateFirst(next);
      count += last ? 1 : 0;
    }
  }
  return many ? { count } : last;
}

/** Builds a Prisma 7-compatible model wrapper around an ORM collection. */
function wrapModel(collection: any): any {
  return {
    findMany: async (args: any = {}) => readRows(collection, args, 'all'),
    findUnique: async (args: any = {}) => readRows(collection, args, 'first'),
    findFirst: async (args: any = {}) => readRows(collection, args, 'first'),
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
      const created = await collection.create(translateCreateData(args.data));
      return readBack(collection, created, args);
    },
    createMany: async (args: any = {}) => {
      const rows = await collection.createAll(args.data);
      return { count: Array.isArray(rows) ? rows.length : 0 };
    },
    update: async (args: any = {}) => {
      const updated = await writeWithAtomic(collection, args.where, args.data, false);
      return readBack(collection, updated, args);
    },
    updateMany: async (args: any = {}) => writeWithAtomic(collection, args.where, args.data, true),
    delete: async (args: any = {}) => {
      let c: any = collection;
      if (args.where) c = translateWhere(c, args.where);
      else c = c.where(all());
      return c.deleteFirst();
    },
    deleteMany: async (args: any = {}) => {
      const c = args.where ? translateWhere(collection, args.where) : collection.where(all());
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
      const specs = aggregateSpecs(args);
      const rows = await c.aggregate((agg: any) => {
        const spec: Record<string, unknown> = {};
        for (const item of specs) {
          spec[item.alias] = item.op === 'count' ? agg.count() : agg[item.op](item.field);
        }
        return spec;
      });
      return rows.map((row: any) => {
        const result = reshapeAggregate(row, specs);
        for (const field of args.by) result[field] = row[field];
        return result;
      });
    },
    aggregate: async (args: any = {}) => {
      let c: any = collection;
      if (args.where) c = translateWhere(c, args.where);
      return runAggregate(c, args);
    },
    upsert: async (args: any = {}) => {
      const where = expandWhere(args.where ?? {});
      const update = translateUpdateData(args.update ?? {});
      const { plain, atomic } = splitAtomic(update);
      if (atomic.length === 0) {
        const written = await collection.upsert({
          create: translateCreateData(args.create),
          update: plain,
          conflictOn: conflictFields(args.where),
        });
        return readBack(collection, written, args);
      }

      for (let attempt = 0; attempt < 5; attempt++) {
        const existing = await wrapModel(collection).findFirst({ where });
        if (existing) {
          const data = { ...plain };
          for (const [field, delta] of atomic) data[field] = Number(existing[field] ?? 0) + delta;
          const identity = existing.id != null ? { id: existing.id } : where;
          const updated = await translateWhere(collection, identity).updateFirst(data);
          return readBack(collection, updated, args);
        }
        try {
          const created = await collection.create(translateCreateData(args.create));
          return readBack(collection, created, args);
        } catch (error) {
          if (!isUniqueConflict(error) || attempt === 4) throw error;
        }
      }
      throw new Error('Upsert failed after repeated unique conflicts');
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
