import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Problem } from './domain.ts';

export function equalSecret(a: string, b: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(a), hash(b));
}

export async function readJson(request: IncomingMessage): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) {
    request.resume();
    throw new Problem(415, 'Ожидается application/json');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  let exceeded = false;
  for await (const chunk of request) {
    size += chunk.length;
    exceeded ||= size > 64 * 1024;
    if (!exceeded) chunks.push(chunk);
  }
  if (exceeded) throw new Problem(413, 'Превышен размер запроса');
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Problem(400, 'Повреждённый JSON');
  }
}

export function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

export function errorResponse(response: ServerResponse, error: unknown): void {
  if (error instanceof Problem) {
    json(response, error.status, { error: error.message });
    return;
  }
  console.error(error instanceof Error ? error.name : 'UnknownError');
  json(response, 500, { error: 'Внутренняя ошибка' });
}
