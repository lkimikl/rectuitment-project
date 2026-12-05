const byId = id => document.getElementById(id);
const statusNames = { NEW: 'Новый', REVIEW: 'На рассмотрении', INTERVIEW: 'Собеседование', HIRED: 'Принят', REJECTED: 'Отказ' };
const transitions = { NEW: ['REVIEW', 'REJECTED'], REVIEW: ['INTERVIEW', 'REJECTED'], INTERVIEW: ['HIRED', 'REJECTED'], HIRED: [], REJECTED: [] };
const catalog = {
  resumes: {
    title: 'Резюме', description: 'Карточки кандидатов и их профессиональные навыки.',
    add: 'Добавить резюме', type: 'Resume', selection: 'id name email title skills notes archived',
    search: 'Имя, специализация или навык',
    fields: [
      ['name', 'Имя кандидата', 100, 'text', true], ['email', 'Электронная почта', 160, 'email', true],
      ['title', 'Специализация', 120, 'text', true], ['skills', 'Навыки через запятую', 819, 'text', false],
      ['notes', 'Заметки', 2000, 'textarea', false]
    ]
  },
  vacancies: {
    title: 'Вакансии', description: 'Открытые позиции и архив заявок работодателей.',
    add: 'Добавить вакансию', type: 'Vacancy', selection: 'id title company location description archived',
    search: 'Позиция, компания или город',
    fields: [
      ['title', 'Название позиции', 120, 'text', true], ['company', 'Компания', 100, 'text', true],
      ['location', 'Локация', 100, 'text', true], ['description', 'Описание', 2000, 'textarea', false]
    ]
  }
};
let tab = 'applications';
let requestNumber = 0;
let editAction;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

async function request(path, data) {
  const options = data === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  };
  const response = await fetch(path, options);
  const body = await response.json();
  if (response.status === 401 && path === '/graphql') showSession(false);
  if (!response.ok) throw new Error(body.error ?? 'Ошибка соединения');
  if (body.errors?.length) throw new Error(body.errors[0].message);
  return body;
}

async function query(source, variables = {}) {
  return (await request('/graphql', { query: source, variables })).data;
}

function notice(message = '') {
  byId('notice').textContent = message;
  byId('notice').hidden = !message;
}
function showSession(signedIn) {
  byId('login').hidden = signedIn;
  for (const id of ['workspace', 'navigation', 'logout']) byId(id).hidden = !signedIn;
  if (signedIn) switchTab(tab);
  else {
    requestNumber++;
    byId('results').replaceChildren();
    byId('editor').close();
  }
}

function button(label, action) {
  const node = element('button', label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function selectOptions(items, first) {
  const options = items.map(([value, name]) => new Option(name, value));
  if (first) options.unshift(new Option(first, ''));
  return options;
}

function switchTab(next) {
  tab = next;
  const config = catalog[tab];
  byId('page-title').textContent = config?.title ?? 'Отклики';
  byId('page-description').textContent = config?.description ?? 'Подбор кандидатов и этапы работы с откликами.';
  byId('add').textContent = config?.add ?? 'Создать отклик';
  byId('search-group').hidden = byId('archive-group').hidden = !config;
  byId('status-group').hidden = Boolean(config);
  byId('search').value = byId('status').value = '';
  byId('archive').checked = false;
  byId('search').placeholder = config?.search ?? '';
  for (const node of byId('navigation').querySelectorAll('button')) {
    if (node.dataset.tab === tab) node.setAttribute('aria-current', 'page');
    else node.removeAttribute('aria-current');
  }
  void refresh();
}

function card(title, subtitle, detail, badge, buttons) {
  const article = element('article', '', 'record');
  const content = element('div');
  content.append(element('h2', title), element('p', subtitle));
  if (detail) content.append(element('p', detail, 'record-detail'));
  if (badge) content.append(element('span', badge, 'badge'));
  article.append(content);
  if (buttons.length) {
    const actions = element('div', '', 'actions');
    actions.append(...buttons);
    article.append(actions);
  }
  return article;
}

async function refresh() {
  const sequence = ++requestNumber;
  const current = tab;
  const config = catalog[current];
  const results = byId('results');
  results.replaceChildren(element('p', 'Загрузка…', 'empty'));
  notice();
  try {
    let cards;
    if (config) {
      const data = await query(
        `query Catalog($q:String,$archive:Boolean){ ${current}(query:$q,includeArchived:$archive){${config.selection}} }`,
        { q: byId('search').value, archive: byId('archive').checked }
      );
      cards = data[current].map(row => card(
        row.name ?? row.title,
        row.name ? `${row.title} · ${row.email}` : `${row.company} · ${row.location}`,
        row.name ? [row.skills.join(', '), row.notes].filter(Boolean).join('\n') : row.description,
        row.archived ? 'В архиве' : '',
        row.archived ? [] : [
          button('Изменить', () => openCatalog(config, row)),
          button('В архив', () => archive(config, row))
        ]
      ));
    } else {
      const data = await query(
        'query Pipeline($status:ApplicationStatus){ applications(status:$status){id resumeId vacancyId status createdAt} resumes(includeArchived:true){id name} vacancies(includeArchived:true){id title company} }',
        { status: byId('status').value || null }
      );
      const resumes = new Map(data.resumes.map(row => [row.id, row.name]));
      const vacancies = new Map(data.vacancies.map(row => [row.id, `${row.title} · ${row.company}`]));
      cards = data.applications.map(row => card(
        resumes.get(row.resumeId) ?? row.resumeId, vacancies.get(row.vacancyId) ?? row.vacancyId,
        `Создан ${new Intl.DateTimeFormat('ru', { dateStyle: 'medium' }).format(new Date(row.createdAt))}`,
        statusNames[row.status],
        transitions[row.status].length ? [button('Сменить статус', () => openStatus(row))] : []
      ));
    }
    if (sequence !== requestNumber) return;
    results.replaceChildren(...(cards.length ? cards : [element('p', 'Записей пока нет.', 'empty')]));
  } catch (error) {
    if (sequence === requestNumber) results.replaceChildren(element('p', error.message, 'empty'));
  }
}

function control(name, label, node) {
  node.name = name;
  const wrapper = element('label', label);
  wrapper.append(node);
  return wrapper;
}

function modal(title, fields, action, submit = 'Сохранить') {
  byId('editor-title').textContent = title;
  byId('editor-fields').replaceChildren(...fields);
  byId('form-error').hidden = true;
  byId('save').textContent = submit;
  editAction = action;
  byId('editor').showModal();
}

function openCatalog(config, row) {
  const fields = config.fields.map(([name, label, max, type, required]) => {
    const node = element(type === 'textarea' ? 'textarea' : 'input');
    if (node.tagName === 'INPUT') node.type = type;
    node.maxLength = max;
    node.required = required;
    node.value = Array.isArray(row?.[name]) ? row[name].join(', ') : row?.[name] ?? '';
    return control(name, label, node);
  });
  modal(row ? 'Изменить карточку' : config.add, fields, async form => {
    const input = Object.fromEntries(form);
    if (config.type === 'Resume') input.skills = input.skills.split(',').map(skill => skill.trim()).filter(Boolean);
    await query(`mutation Save($input:${config.type}Input!,$id:ID){save${config.type}(input:$input,id:$id){id}}`,
      { input, id: row?.id ?? null });
  });
}

function archive(config, row) {
  modal('Перенести карточку в архив?', [
    element('p', 'История связанных откликов сохранится. Создавать новые отклики по этой карточке будет нельзя.')
  ], () => query(`mutation Archive($id:ID!){archive${config.type}(id:$id){id}}`, { id: row.id }), 'В архив');
}

async function openApplication() {
  const add = byId('add');
  add.disabled = true;
  notice();
  try {
    const data = await query('{resumes{id name title} vacancies{id title company}}');
    if (tab !== 'applications' || byId('workspace').hidden) return;
    if (!data.resumes.length || !data.vacancies.length) {
      notice('Для отклика добавьте хотя бы одно действующее резюме и одну открытую вакансию.');
      return;
    }
    const resume = element('select');
    resume.required = true;
    resume.append(...selectOptions(data.resumes.map(row => [row.id, `${row.name} · ${row.title}`]), 'Выберите резюме'));
    const vacancy = element('select');
    vacancy.required = true;
    vacancy.append(...selectOptions(data.vacancies.map(row => [row.id, `${row.title} · ${row.company}`]), 'Выберите вакансию'));
    modal('Создать отклик', [control('resumeId', 'Резюме', resume), control('vacancyId', 'Вакансия', vacancy)], form =>
      query('mutation Create($resumeId:ID!,$vacancyId:ID!){createApplication(resumeId:$resumeId,vacancyId:$vacancyId){id}}', Object.fromEntries(form)));
  } catch (error) {
    notice(error.message);
  } finally {
    add.disabled = false;
  }
}

function openStatus(row) {
  const status = element('select');
  status.append(...selectOptions(transitions[row.status].map(next => [next, statusNames[next]])));
  modal('Изменить статус', [control('status', 'Новый статус', status)], form =>
    query('mutation Move($id:ID!,$status:ApplicationStatus!){changeApplicationStatus(id:$id,status:$status){id}}',
      { id: row.id, status: form.get('status') }));
}

byId('status').append(...selectOptions(Object.entries(statusNames), 'Все статусы'));
byId('navigation').addEventListener('click', event => {
  const target = event.target.closest('button[data-tab]');
  if (target) switchTab(target.dataset.tab);
});
byId('filters').addEventListener('submit', event => { event.preventDefault(); void refresh(); });
byId('add').addEventListener('click', () => catalog[tab] ? openCatalog(catalog[tab]) : void openApplication());
byId('cancel').addEventListener('click', () => byId('editor').close());
byId('editor').addEventListener('cancel', event => {
  if (byId('save').disabled) event.preventDefault();
});
byId('editor-form').addEventListener('submit', async event => {
  event.preventDefault();
  const save = byId('save');
  const errorBox = byId('form-error');
  save.disabled = byId('cancel').disabled = true;
  errorBox.hidden = true;
  try {
    await editAction(new FormData(event.currentTarget));
    byId('editor').close();
    await refresh();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    save.disabled = byId('cancel').disabled = false;
  }
});
byId('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    const state = await request('/session', Object.fromEntries(new FormData(form)));
    form.reset();
    showSession(state.signedIn);
  } catch (error) {
    notice(error.message);
  }
});
byId('logout').addEventListener('click', async () => {
  try {
    await request('/session', { logout: true });
    notice();
    showSession(false);
  } catch (error) {
    notice(error.message);
  }
});
request('/session').then(state => showSession(state.signedIn)).catch(error => notice(error.message));
