import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { prisma } from '@workspace/db';
import dotenv from 'dotenv';

const envPath = [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')].find(
  existsSync,
);
if (envPath) dotenv.config({ path: envPath });

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfToday(): Date {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return today;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

function _addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setUTCMonth(result.getUTCMonth() + months);
  return result;
}

function currentQuarter(date: Date): string {
  return `${date.getUTCFullYear()}-Q${Math.floor(date.getUTCMonth() / 3) + 1}`;
}

function assertSafeToSeed() {
  if (process.env.NODE_ENV === 'production' && process.env.SEED_FORCE !== 'true') {
    throw new Error(
      'Refusing to seed a production database. Set SEED_FORCE=true to override this guard.',
    );
  }
}

async function seed() {
  assertSafeToSeed();

  const today = startOfToday();
  const quarter = currentQuarter(today);
  console.log(`Seeding Aya demo data for ${today.toISOString().slice(0, 10)}...`);

  if (process.env.SEED_RESET_USERS === 'true') {
    // Browser tests need a deterministic first administrator. Audit events
    // are reset with the users because their actor relation is nullable.
    await prisma.auditLog.deleteMany();
    await prisma.session.deleteMany();
    await prisma.account.deleteMany();
    await prisma.verification.deleteMany();
    await prisma.user.deleteMany();
  }

  // Business data is reset so the demo stays deterministic. Conversations are
  // intentionally preserved unless SEED_RESET_CONVERSATIONS=true is set.
  await prisma.performance.deleteMany();
  await prisma.contract.deleteMany();
  await prisma.assignment.deleteMany();
  await prisma.skill.deleteMany();
  await prisma.contact.deleteMany();
  await prisma.developer.deleteMany();
  await prisma.client.deleteMany();

  if (process.env.SEED_RESET_CONVERSATIONS === 'true') {
    await prisma.message.deleteMany();
    await prisma.conversation.deleteMany();
  }

  // ─── Clients ────────────────────────────────────────

  const clientData = [
    { name: 'UnionBank', industry: 'fintech' },
    { name: 'Ayala Malls', industry: 'retail' },
    { name: 'Robinsons Land', industry: 'real-estate' },
    { name: 'Metrobank', industry: 'banking' },
    { name: 'PayMongo', industry: 'fintech' },
    { name: 'Groover Delivery', industry: 'logistics' },
  ];

  const clientsByName = new Map<string, { id: string; name: string }>();
  for (const client of clientData) {
    const created = await prisma.client.create({ data: client });
    clientsByName.set(created.name, created);
  }

  const clientId = (name: string): string => {
    const client = clientsByName.get(name);
    if (!client) throw new Error(`Unknown client in seed data: ${name}`);
    return client.id;
  };

  // ─── Contacts ───────────────────────────────────────

  const contactData = [
    {
      name: 'Reyes, Maria',
      role: 'Account Manager',
      email: 'mreyes@unionbank.ph',
      phone: '+63 2 8988-8888',
      client: 'UnionBank',
    },
    {
      name: 'Santos, Jose',
      role: 'Operations Lead',
      email: 'jsantos@ayalamalls.ph',
      phone: '+63 2 7777-7777',
      client: 'Ayala Malls',
    },
    {
      name: 'Lim, Grace',
      role: 'Procurement Officer',
      email: 'glim@robinsonsland.ph',
      phone: '+63 2 398-3734',
      client: 'Robinsons Land',
    },
    {
      name: 'Cruz, Pedro',
      role: 'Branch Manager',
      email: 'pcruz@metrobank.ph',
      phone: '+63 2 898-8000',
      client: 'Metrobank',
    },
    {
      name: 'Lim, Kendrick',
      role: 'Integration Lead',
      email: 'klim@paymongo.ph',
      phone: '+63 2 8822-2222',
      client: 'PayMongo',
    },
    {
      name: 'Del Rosario, Ana',
      role: 'Logistics Coordinator',
      email: 'adelrosario@groover.ph',
      phone: '+63 2 555-5555',
      client: 'Groover Delivery',
    },
  ];

  for (const contact of contactData) {
    const { client: clientName, ...rest } = contact as any;
    await prisma.contact.create({
      data: { ...rest, clientId: clientId(clientName) },
    });
  }

  // ─── Developers ─────────────────────────────────────

  const developerData = [
    {
      name: 'Alicia Reyes',
      email: 'areyes@aya.ph',
      role: 'developer',
      seniority: 'senior',
      avatarUrl: null,
      benchSince: null,
      skills: [
        { name: 'TypeScript', level: 'expert', yearsExp: 8 },
        { name: 'React', level: 'expert', yearsExp: 7 },
        { name: 'Node.js', level: 'advanced', yearsExp: 6 },
      ],
    },
    {
      name: 'Ben Santos',
      email: 'bsantos@aya.ph',
      role: 'developer',
      seniority: 'mid',
      avatarUrl: null,
      benchSince: addDays(today, -14),
      skills: [
        { name: 'Python', level: 'advanced', yearsExp: 5 },
        { name: 'PostgreSQL', level: 'intermediate', yearsExp: 4 },
        { name: 'AWS', level: 'intermediate', yearsExp: 3 },
      ],
    },
    {
      name: 'Carmen Lim',
      email: 'clim@aya.ph',
      role: 'developer',
      seniority: 'junior',
      avatarUrl: null,
      benchSince: null,
      skills: [{ name: 'JavaScript', level: 'intermediate', yearsExp: 2 }],
    },
    {
      name: 'Diego Cruz',
      email: 'dcruz@aya.ph',
      role: 'developer',
      seniority: 'lead',
      avatarUrl: null,
      benchSince: null,
      skills: [
        { name: 'System Design', level: 'expert', yearsExp: 12 },
        { name: 'TypeScript', level: 'expert', yearsExp: 10 },
      ],
    },
    {
      name: 'Elena Del Rosario',
      email: 'edelrosario@aya.ph',
      role: 'developer',
      seniority: 'senior',
      avatarUrl: null,
      benchSince: addDays(today, -45),
      skills: [
        { name: 'React Native', level: 'advanced', yearsExp: 6 },
        { name: 'Firebase', level: 'intermediate', yearsExp: 5 },
      ],
    },
  ];

  const developerIdByName = new Map<string, string>();

  for (const dev of developerData) {
    const { skills, ...rest } = dev as any;
    const created = await prisma.developer.create({
      data: { ...rest, skills: { create: skills } },
    });
    // eslint-disable-next-line no-console
    console.log(`Created developer ${created.name} with ${skills.length} skills.`);
    developerIdByName.set(created.name, created.id);
  }

  // ─── Assignments ────────────────────────────────────

  const assignmentData = [
    {
      projectName: 'UnionBank Core Migration',
      status: 'active',
      startDate: addDays(today, -60),
      endDate: addDays(today, 120),
      developer: 'Alicia Reyes',
      client: 'UnionBank',
    },
    {
      projectName: 'Ayala Malls Loyalty App',
      status: 'active',
      startDate: addDays(today, -30),
      endDate: addDays(today, 90),
      developer: 'Ben Santos',
      client: 'Ayala Malls',
    },
    {
      projectName: 'Robinsons Land ETL',
      status: 'transition',
      startDate: addDays(today, -15),
      endDate: addDays(today, 45),
      developer: 'Carmen Lim',
      client: 'Robinsons Land',
    },
    {
      projectName: 'Metrobank API Gateway',
      status: 'active',
      startDate: addDays(today, -90),
      endDate: addDays(today, 365),
      developer: 'Diego Cruz',
      client: 'Metrobank',
    },
    {
      projectName: 'PayMongo Webhooks',
      status: 'completed',
      startDate: addDays(today, -120),
      endDate: addDays(today, -30),
      developer: 'Alicia Reyes',
      client: 'PayMongo',
    },
    {
      projectName: 'Groover Fleet Tracking',
      status: 'active',
      startDate: addDays(today, -7),
      endDate: addDays(today, 60),
      developer: 'Elena Del Rosario',
      client: 'Groover Delivery',
    },
  ];

  for (const assignment of assignmentData) {
    const { developer: developerName, client: clientName, ...rest } = assignment as any;
    const devId = developerIdByName.get(developerName);
    if (!devId) throw new Error(`Unknown developer in seed assignment: ${developerName}`);
    await prisma.assignment.create({
      data: { ...rest, developerId: devId, clientId: clientId(clientName) },
    });
  }

  // ─── Contracts ──────────────────────────────────────

  const contractData = [
    {
      startDate: addDays(today, -60),
      endDate: addDays(today, 120),
      billingRate: '150000',
      status: 'active',
      developer: 'Alicia Reyes',
      client: 'UnionBank',
    },
    {
      startDate: addDays(today, -30),
      endDate: addDays(today, 90),
      billingRate: '120000',
      status: 'active',
      developer: 'Ben Santos',
      client: 'Ayala Malls',
    },
    {
      startDate: addDays(today, -15),
      endDate: addDays(today, 45),
      billingRate: '90000',
      status: 'transition',
      developer: 'Carmen Lim',
      client: 'Robinsons Land',
    },
    {
      startDate: addDays(today, -90),
      endDate: addDays(today, 365),
      billingRate: '180000',
      status: 'active',
      developer: 'Diego Cruz',
      client: 'Metrobank',
    },
    {
      startDate: addDays(today, -120),
      endDate: addDays(today, -30),
      billingRate: '140000',
      status: 'completed',
      developer: 'Alicia Reyes',
      client: 'PayMongo',
    },
    {
      startDate: addDays(today, -7),
      endDate: addDays(today, 60),
      billingRate: '110000',
      status: 'active',
      developer: 'Elena Del Rosario',
      client: 'Groover Delivery',
    },
  ];

  for (const contract of contractData) {
    const { developer: developerName, client: clientName, ...rest } = contract as any;
    const devId = developerIdByName.get(developerName);
    if (!devId) throw new Error(`Unknown developer in seed contract: ${developerName}`);
    await prisma.contract.create({
      data: { ...rest, developerId: devId, clientId: clientId(clientName) },
    });
  }

  // ─── Performance ────────────────────────────────────

  const performanceData = [
    {
      period: quarter,
      velocity: 24,
      prMergeTime: 2.5,
      codeQuality: 88,
      clientRating: 4.5,
      notes: null,
      developer: 'Alicia Reyes',
    },
    {
      period: quarter,
      velocity: 18,
      prMergeTime: 4.0,
      codeQuality: 72,
      clientRating: 3.8,
      notes: null,
      developer: 'Ben Santos',
    },
    {
      period: quarter,
      velocity: 12,
      prMergeTime: 6.0,
      codeQuality: 65,
      clientRating: 3.0,
      notes: null,
      developer: 'Carmen Lim',
    },
    {
      period: quarter,
      velocity: 30,
      prMergeTime: 1.5,
      codeQuality: 92,
      clientRating: 4.8,
      notes: null,
      developer: 'Diego Cruz',
    },
    {
      period: quarter,
      velocity: 15,
      prMergeTime: 5.0,
      codeQuality: 70,
      clientRating: null,
      notes: null,
      developer: 'Elena Del Rosario',
    },
  ];

  for (const perf of performanceData) {
    const { developer: developerName, ...rest } = perf as any;
    const devId = developerIdByName.get(developerName);
    if (!devId) throw new Error(`Unknown developer in seed performance: ${developerName}`);
    await prisma.performance.create({
      data: { ...rest, developerId: devId },
    });
  }

  // ─── Summary ────────────────────────────────────────

  const counts = await Promise.all([
    prisma.client.count(),
    prisma.developer.count(),
    prisma.skill.count(),
    prisma.assignment.count(),
    prisma.contract.count(),
    prisma.performance.count(),
  ]);

  // eslint-disable-next-line no-console
  console.log(
    `Seed complete: ${counts[0]} clients, ${counts[1]} developers, ${counts[2]} skills, ` +
      `${counts[3]} assignments, ${counts[4]} contracts, ${counts[5]} performance records.`,
  );
}

seed()
  .catch((error) => {
    // eslint-disable-next-line no-console
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(() => void prisma.close());
