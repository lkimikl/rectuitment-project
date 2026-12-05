import { Problem } from './domain.ts';

export function serviceClient(addresses: Record<string, string>, token: string) {
  return async function call(service: string, path: string, method = 'GET', payload?: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(new URL(path, addresses[service]), {
        method,
        headers: { 'x-internal-token': token, 'content-type': 'application/json' },
        body: payload === undefined ? undefined : JSON.stringify(payload),
        signal: AbortSignal.timeout(4000)
      });
    } catch {
      throw new Problem(503, 'Внутренний сервис временно недоступен');
    }
    const result = await response.json() as { error?: string };
    if (!response.ok) {
      if ([400, 404, 409].includes(response.status)) {
        throw new Problem(response.status, result.error ?? 'Ошибка запроса');
      }
      throw new Problem(503, 'Внутренний сервис временно недоступен');
    }
    return result;
  };
}
