import type { Models } from '@workspace/db';
import { daysBetween, startOfToday } from '../domain/staffing';

type ContractDeveloper = Pick<Models.Developer, 'id' | 'name' | 'role' | 'seniority'>;
type ContractClient = Pick<Models.Client, 'id' | 'name' | 'industry'>;

export type ContractRecord = Omit<Models.Contract, 'developer' | 'client'> & {
  developer: ContractDeveloper;
  client: ContractClient;
};

/**
 * Loads the developer and client summaries every contract response includes.
 * `toContract` reads those relations, so apply this before mapping.
 */
export function contractInclude(contracts: {
  include(relation: string, refine: (related: any) => any): any;
}) {
  return contracts
    .include('developer', (developer) => developer.select('id', 'name', 'role', 'seniority'))
    .include('client', (client) => client.select('id', 'name', 'industry'));
}

/**
 * Converts a contract, including its Decimal billing rate, into the plain JSON
 * shape shared by every management endpoint.
 */
export function toContract(contract: ContractRecord) {
  const today = startOfToday();
  const daysUntilExpiry = daysBetween(today, contract.endDate);
  return {
    id: contract.id,
    developerId: contract.developerId,
    developer: contract.developer,
    clientId: contract.clientId,
    client: contract.client,
    startDate: contract.startDate,
    endDate: contract.endDate,
    billingRate: Number(contract.billingRate),
    status: contract.status,
    daysUntilExpiry,
    isExpired: daysUntilExpiry < 0,
    createdAt: contract.createdAt,
    updatedAt: contract.updatedAt,
  };
}
