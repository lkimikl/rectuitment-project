import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:8080';
const password = process.env.DEMO_PASSWORD ?? 'recruit-demo';
const suffix = randomUUID().slice(0, 8);
let cookie;

async function post(path, body, session = cookie) {
  return fetch(new URL(path, base), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(session ? { Cookie: session } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000)
  });
}

async function gql(query, variables = {}, expectedError) {
  const response = await post('/graphql', { query, variables });
  assert.equal(response.status, 200);
  const result = await response.json();
  if (expectedError) {
    assert.equal(result.errors?.[0]?.extensions?.status, expectedError, JSON.stringify(result));
    return;
  }
  assert.equal(result.errors, undefined, JSON.stringify(result));
  return result.data;
}

const saveResume = 'mutation($input:ResumeInput!,$id:ID){saveResume(input:$input,id:$id){id title}}';
const saveVacancy = 'mutation($input:VacancyInput!,$id:ID){saveVacancy(input:$input,id:$id){id location}}';
const create = 'mutation($r:ID!,$v:ID!){createApplication(resumeId:$r,vacancyId:$v){id status}}';
const move = 'mutation($id:ID!,$s:ApplicationStatus!){changeApplicationStatus(id:$id,status:$s){id status}}';

assert.equal((await fetch(new URL('/healthz', base))).status, 200);
assert.match(await (await fetch(base)).text(), /Кадровое бюро/);
assert.equal((await post('/graphql', { query: '{resumes{id}}' })).status, 401);
assert.equal((await post('/session', { password: password + '-invalid' })).status, 401);
const login = await post('/session', { password });
assert.equal(login.status, 200);
const sessionHeader = login.headers.get('set-cookie');
assert.match(sessionHeader, /HttpOnly; SameSite=Strict/);
cookie = sessionHeader.split(';')[0];

const inputR = { name: 'Ирина Демина', email: `${suffix}@example.test`, title: 'Разработчик', skills: [`TypeScript-${suffix}`], notes: '' };
const inputV = { title: `Разработчик API ${suffix}`, company: 'Демо Вектор', location: 'Москва', description: 'Учебная вакансия' };
await gql(saveResume, { input: { ...inputR, email: 'invalid' } }, 400);
const { saveResume: resume } = await gql(saveResume, { input: inputR });
const { saveVacancy: vacancy } = await gql(saveVacancy, { input: inputV });
assert.equal((await gql(saveResume, { id: resume.id, input: { ...inputR, title: 'Инженер API' } })).saveResume.title, 'Инженер API');
assert.equal((await gql(saveVacancy, { id: vacancy.id, input: { ...inputV, location: 'Казань' } })).saveVacancy.location, 'Казань');
const search = 'query($q:String){resumes(query:$q){id} vacancies(query:$q){id}}';
const found = await gql(search, { q: suffix });
assert.deepEqual(found.resumes.map(row => row.id), [resume.id]);
assert.deepEqual(found.vacancies.map(row => row.id), [vacancy.id]);
assert.deepEqual((await gql(search, { q: '.*' })).resumes, []);

const idPair = { r: resume.id, v: vacancy.id };
await gql(create, { r: resume.id, v: '000000000000000000000000' }, 404);
const responses = await Promise.all([post('/graphql', { query: create, variables: idPair }), post('/graphql', { query: create, variables: idPair })]);
const attempts = await Promise.all(responses.map(response => response.json()));
const successful = attempts.filter(result => result.data?.createApplication);
assert.equal(successful.length, 1, JSON.stringify(attempts));
assert.equal(attempts.find(result => result.errors)?.errors[0].extensions.status, 409);
const application = successful[0].data.createApplication;
assert.equal(application.status, 'NEW');
await gql(move, { id: application.id, s: 'HIRED' }, 409);
const competingMoves = await Promise.all([post('/graphql', { query: move, variables: { id: application.id, s: 'REVIEW' } }),
  post('/graphql', { query: move, variables: { id: application.id, s: 'REVIEW' } })]);
const moves = await Promise.all(competingMoves.map(response => response.json()));
assert.equal(moves.filter(result => result.data?.changeApplicationStatus).length, 1);
assert.equal(moves.find(result => result.errors)?.errors[0].extensions.status, 409);
for (const status of ['INTERVIEW', 'HIRED']) {
  assert.equal((await gql(move, { id: application.id, s: status })).changeApplicationStatus.status, status);
}
const hired = await gql('{applications(status:HIRED){id resumeId vacancyId}}');
assert.deepEqual(hired.applications.find(row => row.id === application.id),
  { id: application.id, resumeId: resume.id, vacancyId: vacancy.id });

for (const [type, row] of [['Resume', resume], ['Vacancy', vacancy]]) {
  await gql(`mutation($id:ID!){archive${type}(id:$id){id archived}}`, { id: row.id });
}
const archived = await gql('query($q:String){resumes(query:$q,includeArchived:true){id archived} vacancies(query:$q,includeArchived:true){id archived}}', { q: suffix });
assert.equal(archived.resumes[0].archived, true);
assert.equal(archived.vacancies[0].archived, true);
assert.deepEqual((await gql(search, { q: suffix })).resumes, []);
await gql(create, idPair, 409);
await gql(saveResume, { id: resume.id, input: inputR }, 409);
assert.equal((await gql('{applications(status:HIRED){id}}')).applications.some(row => row.id === application.id), true);
const logout = await post('/session', { logout: true });
assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
console.log('Smoke: вход, резюме, вакансии, поиск, отклики, конкурентные конфликты, статусы, архив и выход — успешно.');
