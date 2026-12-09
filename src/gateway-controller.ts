import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildSchema, graphql, GraphQLError } from 'graphql';
import { asObject, identifier, Problem } from './domain.ts';
import { equalSecret, json, readJson } from './http.ts';
import type { serviceClient } from './service-client.ts';

const schema = buildSchema(readFileSync(new URL('./schema.graphql', import.meta.url), 'utf8'));
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/experience.js', ['experience.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']]
].map(([path, [name, type]]) => [
  path, { type, content: readFileSync(new URL(`../public/${name}`, import.meta.url)) }
]));

export function gatewayController(
  call: ReturnType<typeof serviceClient>,
  password: string,
  secret: string,
  secure: boolean
) {
  const sign = (time: string) => createHmac('sha256', secret).update(time).digest('base64url');
  function signedIn(request: IncomingMessage): boolean {
    const cookie = (request.headers.cookie ?? '').split(';').map(part => part.trim())
      .find(part => part.startsWith('agency_session='));
    if (!cookie) return false;
    const [time, signature] = cookie.slice('agency_session='.length).split('.');
    return Boolean(signature && /^\d+$/.test(time) && Number(time) > Date.now() && equalSecret(signature, sign(time)));
  }

  function setCookie(response: ServerResponse, value: string, age: number) {
    response.setHeader('Set-Cookie',
      `agency_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}`);
  }

  function list(service: string, { query, includeArchived }: { query?: string; includeArchived?: boolean }) {
    const params = new URLSearchParams({ query: query ?? '', includeArchived: String(includeArchived === true) });
    return call(service, `/items?${params}`);
  }
  function save(service: string, { id, input }: { id?: string; input: unknown }) {
    return id == null
      ? call(service, '/items', 'POST', input)
      : call(service, `/items/${identifier(id)}`, 'PUT', input);
  }
  const resolvers = {
    resumes: (args: Parameters<typeof list>[1]) => list('resumes', args),
    vacancies: (args: Parameters<typeof list>[1]) => list('vacancies', args),
    applications: ({ status }: { status?: string }) => call('applications', status ? `/items?status=${status}` : '/items'),
    saveResume: (args: Parameters<typeof save>[1]) => save('resumes', args),
    saveVacancy: (args: Parameters<typeof save>[1]) => save('vacancies', args),
    archiveResume: ({ id }: { id: string }) => call('resumes', `/items/${identifier(id)}/archive`, 'POST'),
    archiveVacancy: ({ id }: { id: string }) => call('vacancies', `/items/${identifier(id)}/archive`, 'POST'),
    createApplication: (args: { resumeId: string; vacancyId: string }) => call('applications', '/items', 'POST', args),
    refreshApplicationMatch: ({ id }: { id: string }) => call('applications', `/items/${identifier(id)}/match`, 'PUT'),
    changeApplicationStatus: ({ id, status }: { id: string; status: string }) =>
      call('applications', `/items/${identifier(id)}/status`, 'PUT', { status })
  };
  const rootValue = Object.fromEntries(Object.entries(resolvers).map(([field, resolver]) => [
    field, async (args: never) => {
      try {
        return await resolver(args);
      } catch (error) {
        if (error instanceof Problem) throw new GraphQLError(error.message, { extensions: { status: error.status } });
        throw new GraphQLError('Внутренняя ошибка');
      }
    }
  ]));

  return async (request: IncomingMessage, response: ServerResponse, url: URL) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    if (request.method === 'GET') {
      if (url.pathname === '/healthz') return json(response, 200, { ok: true });
      if (url.pathname === '/session') return json(response, 200, { signedIn: signedIn(request) });
      const asset = assets.get(url.pathname);
      if (asset) {
        response.writeHead(200, { 'Content-Type': asset.type, 'Cache-Control': 'no-cache' });
        response.end(asset.content);
        return;
      }
    }
    if (request.method === 'POST' && url.pathname === '/session') {
      const body = asObject(await readJson(request));
      if (body.logout === true) {
        setCookie(response, '', 0);
        return json(response, 200, { signedIn: false });
      }
      if (typeof body.password !== 'string' || !equalSecret(body.password, password)) throw new Problem(401, 'Неверный пароль');
      const time = String(Date.now() + 8 * 60 * 60 * 1000);
      setCookie(response, `${time}.${sign(time)}`, 28800);
      return json(response, 200, { signedIn: true });
    }
    if (request.method === 'POST' && url.pathname === '/graphql') {
      if (!signedIn(request)) throw new Problem(401, 'Войдите в систему');
      const body = asObject(await readJson(request));
      if (typeof body.query !== 'string') throw new Problem(400, 'Укажите запрос GraphQL');
      const result = await graphql({
        schema,
        source: body.query,
        rootValue,
        variableValues: body.variables == null ? undefined : asObject(body.variables),
        operationName: typeof body.operationName === 'string' ? body.operationName : undefined
      });
      return json(response, 200, result);
    }
    throw new Problem(404, 'Страница не найдена');
  };
}
