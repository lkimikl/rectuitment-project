import type { IncomingMessage } from 'node:http';
import { experienceMatch } from '../public/experience.js';
import { Problem, applicationStatus, asObject, identifier } from './domain.ts';
import { readJson } from './http.ts';
import type { openStore } from './store.ts';
import type { serviceClient } from './service-client.ts';

export async function applicationsController(
  store: Awaited<ReturnType<typeof openStore>>,
  call: ReturnType<typeof serviceClient>,
  request: IncomingMessage,
  url: URL
): Promise<unknown> {
  if (url.pathname === '/items' && request.method === 'GET') {
    const status = url.searchParams.get('status');
    return store.list(status ? { status: applicationStatus(status) } : {}, 'createdAt');
  }
  if (url.pathname === '/items' && request.method === 'POST') {
    const data = asObject(await readJson(request));
    const resumeId = identifier(data.resumeId);
    const vacancyId = identifier(data.vacancyId);
    const records = await Promise.all([
      call('resumes', `/items/${resumeId}`), call('vacancies', `/items/${vacancyId}`)
    ]);
    const [resume, vacancy] = records.map(asObject);
    if (resume.archived !== false || vacancy.archived !== false) {
      throw new Problem(409, 'Выберите действующие резюме и вакансию');
    }
    const now = new Date().toISOString();
    const experienceMatchPercent = experienceMatch(resume.experienceYears, vacancy.minExperienceYears);
    return store.insert({ resumeId, vacancyId, status: 'NEW', experienceMatchPercent, createdAt: now, updatedAt: now });
  }
  const statusPath = /^\/items\/([^/]+)\/status$/.exec(url.pathname);
  if (statusPath && request.method === 'PUT') {
    const body = asObject(await readJson(request));
    return store.changeStatus(statusPath[1], applicationStatus(body.status));
  }
  throw new Problem(404, 'Маршрут не найден');
}
