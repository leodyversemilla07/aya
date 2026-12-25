/**
 * One Prisma 8 client per process.
 *
 * Better Auth imports the eager client, and the compatibility facade creates
 * one lazily so Jest can load this package without a top-level Prisma 8 import.
 * Those two module graphs are not always the same instance (source in tests,
 * dist in the server), so the slot lives on globalThis.
 */

const SLOT = Symbol.for('@workspace/db/client');

export interface SharedDatabaseClient {
  client: any;
  postgres: boolean;
}

function readSlot(): SharedDatabaseClient | undefined {
  return (globalThis as typeof globalThis & { [SLOT]?: SharedDatabaseClient })[SLOT];
}

export function peekClient(): SharedDatabaseClient | undefined {
  return readSlot();
}

/**
 * Keeps the first client that reached the slot. Returns that client so a later
 * constructor can close the one it just opened.
 */
export function adoptClient(client: any, postgres: boolean): any {
  const current = readSlot();
  if (current?.client) return current.client;
  (globalThis as typeof globalThis & { [SLOT]?: SharedDatabaseClient })[SLOT] = {
    client,
    postgres,
  };
  return client;
}
