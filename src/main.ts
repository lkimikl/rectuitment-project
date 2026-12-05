import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { applicationsController } from './applications-controller.ts';
import { catalogController } from './catalog-controller.ts';
import { gatewayController } from './gateway-controller.ts';
import { openStore } from './store.ts';
import { serviceClient } from './service-client.ts';
import { equalSecret, errorResponse, json } from './http.ts';
import { Problem } from './domain.ts';

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Укажите ${name}`);
  return value;
}

const service = env('ROLE');
const port = Number(process.env.PORT ?? 8080);
const internalToken = env('INTERNAL_TOKEN');
const addresses = Object.fromEntries(['resumes', 'vacancies', 'applications'].map(name => [
  name, process.env[`${name.toUpperCase()}_URL`] ?? `http://${name}:8080`
]));
const call = serviceClient(addresses, internalToken);
let close = async () => {};
let handler: (request: IncomingMessage, response: ServerResponse, url: URL) => Promise<void>;
if (service === 'gateway') {
  handler = gatewayController(call, env('DEMO_PASSWORD'), env('SESSION_SECRET'), process.env.SECURE_COOKIE === 'true');
} else if (service === 'resumes' || service === 'vacancies' || service === 'applications') {
  const store = await openStore(service, env('MONGO_URI'));
  close = store.close;
  handler = async (request, response, url) => {
    if (request.method === 'GET' && url.pathname === '/healthz') {
      try {
        await store.health();
      } catch {
        throw new Problem(503, 'MongoDB недоступна');
      }
      return json(response, 200, { ok: true });
    }
    const token = request.headers['x-internal-token'];
    if (typeof token !== 'string' || !equalSecret(token, internalToken)) throw new Problem(401, 'Требуется внутренний токен');
    const data = service === 'applications'
      ? await applicationsController(store, call, request, url)
      : await catalogController(service, store, request, url);
    json(response, 200, data);
  };
} else {
  throw new Error(`Неизвестный ROLE: ${service}`);
}

const server = createServer({ requestTimeout: 15000, headersTimeout: 8000 }, (request, response) => {
  Promise.resolve().then(() => handler(request, response, new URL(request.url ?? '/', 'http://localhost')))
    .catch(error => errorResponse(response, error));
});
server.listen(port, process.env.HOST ?? '0.0.0.0', () => console.log(`${service} слушает порт ${port}`));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => void close()));
}
