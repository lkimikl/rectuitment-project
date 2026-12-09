import { isExperienceYears, MAX_EXPERIENCE_YEARS, skillKey } from '../public/experience.js';

export class Problem extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function field(value: unknown, label: string, max: number, required = true): string {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw new Problem(400, `${label}: укажите корректное значение (до ${max} симв.)`);
  }
  return value.trim();
}

export function asObject(value: unknown): Record<string, unknown> {
  if (!value || Array.isArray(value) || typeof value !== 'object') {
    throw new Problem(400, 'Ожидается объект JSON');
  }
  return value as Record<string, unknown>;
}

function years(value: unknown, label: string) {
  if (value === null) return null;
  if (!isExperienceYears(value)) {
    throw new Problem(400, `${label}: введите число от 0 до ${MAX_EXPERIENCE_YEARS}, до одного знака после запятой`);
  }
  return value;
}

function requiredSkills(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 20) {
    throw new Problem(400, 'Укажите от 1 до 20 обязательных навыков');
  }
  const unique = new Map<string, string>();
  for (const skill of value) {
    const name = field(skill, 'Навык', 40);
    if (!unique.has(skillKey(name))) unique.set(skillKey(name), name);
  }
  return [...unique.values()];
}

export function resumeInput(value: unknown) {
  const data = asObject(value);
  const email = field(data.email, 'Электронная почта', 160).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Problem(400, 'Проверьте адрес электронной почты');
  if (!Array.isArray(data.skills) || data.skills.length > 20) throw new Problem(400, 'Допустимо до 20 навыков');
  return {
    name: field(data.name, 'Имя', 100),
    email,
    title: field(data.title, 'Специализация', 120),
    skills: [...new Set(data.skills.map(skill => field(skill, 'Навык', 40)))],
    notes: field(data.notes, 'Заметки', 2000, false),
    ...(Object.hasOwn(data, 'experienceYears') ? { experienceYears: years(data.experienceYears, 'Опыт работы') } : {})
  };
}

export function vacancyInput(value: unknown) {
  const data = asObject(value);
  return {
    title: field(data.title, 'Название', 120),
    company: field(data.company, 'Компания', 100),
    location: field(data.location, 'Локация', 100),
    description: field(data.description, 'Описание', 2000, false),
    ...(Object.hasOwn(data, 'requiredSkills') ? { requiredSkills: requiredSkills(data.requiredSkills) } : {}),
    ...(Object.hasOwn(data, 'minExperienceYears') ? { minExperienceYears: years(data.minExperienceYears, 'Минимальный опыт') } : {})
  };
}

export const transitions: Readonly<Record<string, readonly string[]>> = {
  NEW: ['REVIEW', 'REJECTED'],
  REVIEW: ['INTERVIEW', 'REJECTED'],
  INTERVIEW: ['HIRED', 'REJECTED'],
  HIRED: [],
  REJECTED: []
};

export function applicationStatus(value: unknown): string {
  if (typeof value !== 'string' || !Object.hasOwn(transitions, value)) {
    throw new Problem(400, 'Некорректный статус отклика');
  }
  return value;
}

export function checkTransition(current: string, next: string): void {
  if (!transitions[current]?.includes(next)) {
    throw new Problem(409, 'Переход между этими статусами невозможен');
  }
}

export function identifier(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{24}$/.test(value)) {
    throw new Problem(400, 'Некорректный идентификатор');
  }
  return value;
}
