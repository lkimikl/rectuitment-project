import type { IncomingMessage } from 'node:http';
import { candidateMatch } from '../public/experience.js';
import { Problem, applicationStatus, asObject, identifier } from './domain.ts';
import { readJson } from './http.ts';
import type { openStore } from './store.ts';
import type { serviceClient } from './service-client.ts';

async function loadCards(call: ReturnType<typeof serviceClient>, resumeId: string, vacancyId: string) {
  const [resume, vacancy] = await Promise.all([
    call('resumes', `/items/${resumeId}`), call('vacancies', `/items/${vacancyId}`)
  ]);
  return { resume: asObject(resume), vacancy: asObject(vacancy) };
}

function assess(resume: Record<string, unknown>, vacancy: Record<string, unknown>) {
  const { fitPercent, experiencePercent } = candidateMatch(
    resume.experienceYears, vacancy.minExperienceYears, resume.skills, vacancy.requiredSkills
  );
  return { fitPercent, experienceMatchPercent: experiencePercent };
}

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
    const { resume, vacancy } = await loadCards(call, resumeId, vacancyId);
    if (resume.archived !== false || vacancy.archived !== false) {
      throw new Problem(409, 'Выберите действующие резюме и вакансию');
    }
    const now = new Date().toISOString();
    return store.insert({ resumeId, vacancyId, status: 'NEW', ...assess(resume, vacancy), createdAt: now, updatedAt: now });
  }
  const statusPath = /^\/items\/([^/]+)\/status$/.exec(url.pathname);
  if (statusPath && request.method === 'PUT') {
    const body = asObject(await readJson(request));
    return store.changeStatus(statusPath[1], applicationStatus(body.status));
  }
  const matchPath = /^\/items\/([^/]+)\/match$/.exec(url.pathname);
  if (matchPath && request.method === 'PUT') {
    const id = identifier(matchPath[1]);
    const app = asObject(await store.get(id));
    const { resume, vacancy } = await loadCards(call, identifier(app.resumeId), identifier(app.vacancyId));
    const match = assess(resume, vacancy);
    if (match.fitPercent === null) {
      throw new Problem(409, 'Для оценки укажите опыт в обеих карточках и обязательные навыки в вакансии');
    }
    return store.saveMatch(id, match);
  }
  throw new Problem(404, 'Маршрут не найден');
}
