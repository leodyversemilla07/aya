import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { z } from 'zod';

/** Validates a request body/query and reports every issue in one 400 response. */
export function parseOrThrow<Schema extends z.ZodTypeAny>(
  schema: Schema,
  value: unknown,
): z.infer<Schema> {
  const parsed = schema.safeParse(value ?? {});
  if (!parsed.success) {
    throw new BadRequestException({
      message: parsed.error.issues.map((issue) => {
        const path = issue.path.join('.');
        return path ? `${path}: ${issue.message}` : issue.message;
      }),
      error: 'Bad Request',
    });
  }
  return parsed.data;
}

/**
 * Maps database errors to meaningful HTTP responses instead of leaking
 * database internals. Handles Prisma 8 structured errors (with a `code`
 * property) as well as Prisma 7-style codes and plain Error messages.
 */
export function rethrowPrismaError(error: unknown, entity: string): never {
  if (!(error instanceof Error)) {
    throw new Error('Unknown error', { cause: error });
  }

  const prismaError = error as { code?: string; message?: string; meta?: { target?: unknown } };
  const code = prismaError.code;
  const message = prismaError.message ?? '';

  // Prisma 8 structured errors and Prisma 7 codes
  if (code === 'P2002' || code === 'UNIQUE_CONSTRAINT' || /unique/i.test(message)) {
    const target = Array.isArray(prismaError.meta?.target)
      ? prismaError.meta.target.join(', ')
      : String(prismaError.meta?.target ?? 'a unique field');
    throw new ConflictException(`${entity} already exists (${target}).`);
  }
  if (code === 'P2003' || code === 'FOREIGN_KEY_CONSTRAINT' || /foreign key/i.test(message)) {
    throw new BadRequestException(`${entity} references a record that does not exist.`);
  }
  if (
    code === 'P2025' ||
    code === 'RECORD_NOT_FOUND' ||
    message === 'Record not found' ||
    /not found/i.test(message)
  ) {
    throw new NotFoundException(`${entity} was not found.`);
  }

  throw error;
}

export function emptyToNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function emptyTextToNull(value: string | null | undefined): string | null {
  return emptyToNull(value);
}
