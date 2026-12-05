import type { IncomingMessage } from 'node:http';
import type { Filter, Document } from 'mongodb';
import { Problem, resumeInput, vacancyInput } from './domain.ts';
import { readJson } from './http.ts';
import type { openStore } from './store.ts';

export async function catalogController(
  service: 'resumes' | 'vacancies',
  store: Awaited<ReturnType<typeof openStore>>,
  request: IncomingMessage,
  url: URL
): Promise<unknown> {
  const [, resource, id, action, extra] = url.pathname.split('/');
  if (resource !== 'items' || extra) throw new Problem(404, 'Маршрут не найден');
  if (request.method === 'GET' && !action) {
    if (id) return store.get(id);
    const filter: Filter<Document> = {};
    if (url.searchParams.get('includeArchived') !== 'true') filter.archived = false;
    const search = (url.searchParams.get('query') ?? '').trim();
    if (search.length > 100) throw new Problem(400, 'Поиск ограничен 100 символами');
    if (search) {
      const regex = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const fields = service === 'resumes' ? ['name', 'title', 'skills'] : ['title', 'company', 'location'];
      filter.$or = fields.map(field => ({ [field]: { $regex: regex, $options: 'i' } }));
    }
    return store.list(filter, 'updatedAt');
  }
  if (request.method === 'POST' && id && action === 'archive') {
    return store.updateActive(id, { archived: true });
  }
  if (!action && ((request.method === 'POST' && !id) || (request.method === 'PUT' && id))) {
    const parse = service === 'resumes' ? resumeInput : vacancyInput;
    const fields = parse(await readJson(request));
    return id
      ? store.updateActive(id, fields)
      : store.insert({ ...fields, archived: false, updatedAt: new Date().toISOString() });
  }
  throw new Problem(404, 'Маршрут не найден');
}
