import { existsSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { Plugin, ViteDevServer } from 'vite';

type Handler = (request: Request) => Promise<Response> | Response;

function resolveApiFile(apiDir: string, pathname: string): string | null {
  const segments = pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  if (segments.length === 0) return null;
  const exact = path.join(apiDir, ...segments) + '.ts';
  if (existsSync(exact)) return exact;
  const index = path.join(apiDir, ...segments, 'index.ts');
  if (existsSync(index)) return index;
  return null;
}

async function toRequest(req: IncomingMessage, origin: string): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v));
    else if (value !== undefined) headers.set(key, value);
  }
  const body =
    chunks.length && req.method !== 'GET' && req.method !== 'HEAD'
      ? Buffer.concat(chunks)
      : undefined;
  return new Request(new URL(req.url ?? '/', origin), {
    method: req.method,
    headers,
    body,
  });
}

async function sendResponse(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(Buffer.from(await response.arrayBuffer()));
}

/** Serves apps/flowaccount/api/*.ts during `vite dev` — matching Vercel serverless functions in production. */
export function flowAccountDevApi(): Plugin {
  let server: ViteDevServer;
  return {
    name: 'flowaccount-dev-api',
    apply: 'serve',
    configureServer(s) {
      server = s;
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        try {
          const request = await toRequest(req, `http://${req.headers.host ?? 'localhost:5173'}`);
          const file = resolveApiFile(
            path.resolve(server.config.root, 'api'),
            new URL(request.url).pathname,
          );
          if (!file) {
            return await sendResponse(
              res,
              new Response(JSON.stringify({ error: 'not_found' }), {
                status: 404,
                headers: { 'Content-Type': 'application/json' },
              }),
            );
          }
          const mod = (await server.ssrLoadModule(file)) as Record<string, Handler | undefined>;
          const handler = mod[req.method ?? 'GET'];
          if (!handler) {
            return await sendResponse(res, new Response('Method not allowed', { status: 405 }));
          }
          await sendResponse(res, await handler(request));
        } catch (err) {
          console.error('Dev API error:', err);
          await sendResponse(
            res,
            new Response(JSON.stringify({ error: 'server_error' }), {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }
      });
    },
  };
}
