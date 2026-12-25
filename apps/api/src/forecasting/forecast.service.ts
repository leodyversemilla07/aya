import { Injectable } from '@nestjs/common';
import { models } from '@workspace/db';
import { addDays, startOfToday } from '../domain/staffing';
import {
  buildForecast,
  type CapacityForecast,
  DEFAULT_HORIZON_WEEKS,
  MAX_HORIZON_WEEKS,
} from './forecast';

export interface ForecastOptions {
  weeks?: number;
  clientId?: string;
  today?: Date;
}

@Injectable()
export class ForecastService {
  async forecast(options: ForecastOptions = {}): Promise<CapacityForecast> {
    const today = startOfToday(options.today ?? new Date());
    const weeks = Math.min(
      MAX_HORIZON_WEEKS,
      Math.max(1, Math.floor(options.weeks ?? DEFAULT_HORIZON_WEEKS)),
    );
    const horizonEnd = addDays(today, weeks * 7);
    const db = await models();

    const [developers, contracts] = await Promise.all([
      db.Developer.include('skills', (skills) => skills.orderBy((row) => row.name.asc()))
        .include('assignments', (assignments) => assignments.include('client'))
        .include('performance', (performance) =>
          performance.orderBy((row) => row.createdAt.desc()).limit(1),
        )
        .all(),
      db.Contract.where((row) => row.status.in(['active', 'renewing']))
        .where((row) => row.startDate.lte(today))
        .where((row) => row.endDate.gte(today))
        .where((row) => row.endDate.lte(horizonEnd))
        .include('client')
        .orderBy((row) => row.endDate.asc())
        .all(),
    ]);

    return buildForecast({
      developers: developers.map((developer) => ({
        id: developer.id,
        name: developer.name,
        role: developer.role,
        seniority: developer.seniority,
        benchSince: developer.benchSince,
        skills: developer.skills.map((skill) => ({
          name: skill.name,
          level: skill.level,
          yearsExp: skill.yearsExp,
        })),
        assignments: developer.assignments.map((assignment) => ({
          clientId: assignment.clientId,
          clientName: assignment.client.name,
          clientIndustry: assignment.client.industry,
          startDate: assignment.startDate,
          endDate: assignment.endDate,
          status: assignment.status,
        })),
        performance: developer.performance[0]
          ? {
              clientRating: developer.performance[0].clientRating,
              codeQuality: developer.performance[0].codeQuality,
            }
          : null,
      })),
      contracts: contracts.map((contract) => ({
        id: contract.id,
        developerId: contract.developerId,
        clientId: contract.clientId,
        clientName: contract.client.name,
        clientIndustry: contract.client.industry,
        startDate: contract.startDate,
        endDate: contract.endDate,
        status: contract.status,
        billingRate: Number(contract.billingRate),
      })),
      today,
      weeks,
      ...(options.clientId ? { clientId: options.clientId } : {}),
    });
  }
}
