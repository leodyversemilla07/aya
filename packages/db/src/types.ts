/**
 * Isolation levels the compatibility facade forwards to Prisma 8.
 * These are the real values, not a generated Prisma enum.
 */
export const TransactionIsolationLevel = {
  Serializable: 'Serializable',
  ReadCommitted: 'ReadCommitted',
  RepeatableRead: 'RepeatableRead',
} as const;

/**
 * A filter or write object accepted by the compatibility facade.
 * The facade does not generate per-model input types.
 */
export type DbWhere = Record<string, unknown>;

/** Methods the facade exposes on each model. Results are not generated types. */
export interface ModelDelegate {
  findMany(args?: object): Promise<any[]>;
  findUnique(args?: object): Promise<any>;
  findFirst(args?: object): Promise<any>;
  findUniqueOrThrow(args?: object): Promise<any>;
  findFirstOrThrow(args?: object): Promise<any>;
  create(args?: object): Promise<any>;
  createMany(args?: object): Promise<{ count: number }>;
  update(args?: object): Promise<any>;
  updateMany(args?: object): Promise<{ count: number }>;
  delete(args?: object): Promise<any>;
  deleteMany(args?: object): Promise<{ count: number }>;
  count(args?: object): Promise<number>;
  upsert(args?: object): Promise<any>;
  aggregate(args?: object): Promise<any>;
  groupBy(args?: object): Promise<any[]>;
}

/**
 * The client passed to a `$transaction` callback. It has the same model
 * methods as `prisma`.
 */
export interface DbTransaction {
  user: ModelDelegate;
  session: ModelDelegate;
  account: ModelDelegate;
  verification: ModelDelegate;
  developer: ModelDelegate;
  skill: ModelDelegate;
  client: ModelDelegate;
  contact: ModelDelegate;
  assignment: ModelDelegate;
  contract: ModelDelegate;
  performance: ModelDelegate;
  conversation: ModelDelegate;
  message: ModelDelegate;
  chatUsage: ModelDelegate;
  auditLog: ModelDelegate;
  staffingAlert: ModelDelegate;
  alertDelivery: ModelDelegate;
  notification: ModelDelegate;
  notificationRead: ModelDelegate;
  workerLease: ModelDelegate;
  escalation: ModelDelegate;
  escalationChannel: ModelDelegate;
  escalationPolicy: ModelDelegate;
  escalationPolicyTarget: ModelDelegate;
  $executeRaw(strings: TemplateStringsArray, ...values: unknown[]): Promise<number>;
  $queryRaw(strings: TemplateStringsArray, ...values: unknown[]): Promise<unknown>;
}
