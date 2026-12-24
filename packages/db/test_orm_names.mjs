import sqlite from '@prisma/orm-sqlite/runtime';
import { contractFromJson } from '@prisma/orm-sqlite/static';
import contractJson from './prisma/contract.json' with { type: 'json' };

const contract = contractFromJson(contractJson);
const client = sqlite({ contract, path: 'file:./test_orm_names.db' });
const orm = client.orm;
const auditLog = orm.AuditLog;
console.log('orm.AuditLog type:', typeof auditLog);
console.log('orm.AuditLog methods:', Object.getOwnPropertyNames(Object.getPrototypeOf(auditLog)));
console.log('orm.AuditLog own keys:', Object.keys(auditLog));
console.log('orm.AuditLog.where:', typeof auditLog.where);
console.log('orm.AuditLog.deleteAll:', typeof auditLog.deleteAll);
console.log('orm.AuditLog.deleteAndCount:', typeof auditLog.deleteAndCount);
console.log('orm.AuditLog.deleteFirst:', typeof auditLog.deleteFirst);
await client.close();
