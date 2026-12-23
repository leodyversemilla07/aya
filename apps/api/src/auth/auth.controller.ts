import { All, Controller, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public } from './public.decorator';

@Controller('api/auth')
export class AuthController {
  @All('*')
  @Public()
  async handle(@Req() request: Request, @Res() response: Response) {
    // Load Better Auth lazily so its ESM-only dependency graph is not pulled in
    // for routes that never serve authentication (for example, API e2e tests).
    const { auth } = await import('@workspace/auth');
    const headers = new Headers();
    for (const [name, value] of Object.entries(request.headers)) {
      if (typeof value === 'string') headers.set(name, value);
      else if (Array.isArray(value)) headers.set(name, value.join(', '));
    }

    const body =
      request.method === 'GET' || request.method === 'HEAD'
        ? undefined
        : JSON.stringify(request.body ?? {});
    const result = await auth.handler(
      new Request(`${request.protocol}://${request.get('host')}${request.originalUrl}`, {
        method: request.method,
        headers,
        body,
      }),
    );

    response.status(result.status);
    for (const [key, value] of result.headers) {
      response.setHeader(key, value);
    }
    response.send(await result.text());
  }
}
