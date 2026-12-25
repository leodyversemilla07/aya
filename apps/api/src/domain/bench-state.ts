import { rowCount } from '@workspace/db';
import { occupiedAssignment, startOfToday } from './staffing';

/**
 * Prisma 8 model map, or the `tx` argument of `withTransaction`, that
 * bench-state reconciliation needs. Queries use `Assignment` and `Developer`.
 */
export type BenchStateClient = {
  Assignment: any;
  Developer: any;
};

async function occupiedCount(
  client: Pick<BenchStateClient, 'Assignment'>,
  developerId: string,
  today: Date,
): Promise<number> {
  return rowCount(
    client.Assignment.where({ developerId }).where((row) => occupiedAssignment(row, today)),
  );
}

/**
 * `benchSince` marks the start of a developer's current bench period, so it is
 * only meaningful while they are unassigned:
 *
 * - A developer holding an assignment has no bench period, so it is cleared.
 * - A developer without one is on the bench, so the period is recorded. The
 *   existing date is kept when it is already known; otherwise the bench period
 *   starts today.
 *
 * The dashboard, the agent's roster tool, and the risk alerts all read
 * `benchSince`, so it has to follow the assignment lifecycle instead of
 * drifting out of sync with it.
 */
export async function syncBenchState(
  client: BenchStateClient,
  developerId: string,
  today: Date = startOfToday(),
): Promise<void> {
  const occupied = await occupiedCount(client, developerId, today);

  if (occupied > 0) {
    await client.Developer.where({ id: developerId })
      .where((row) => row.benchSince.isNotNull())
      .updateAndCount({ benchSince: null });
    return;
  }

  await client.Developer.where({ id: developerId })
    .where((row) => row.benchSince.isNull())
    .updateAndCount({ benchSince: today });
}

/**
 * Reports whether a developer currently occupies an assignment, which decides
 * if a bench start date makes sense for them.
 */
export async function isCurrentlyAssigned(
  client: Pick<BenchStateClient, 'Assignment'>,
  developerId: string,
  today: Date = startOfToday(),
): Promise<boolean> {
  const occupied = await occupiedCount(client, developerId, today);
  return occupied > 0;
}
