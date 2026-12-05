import assert from 'node:assert/strict';
import test from 'node:test';
import { applicationStatus, checkTransition, identifier, resumeInput, vacancyInput } from '../src/domain.ts';

test('резюме нормализует email и удаляет повторы навыков', () => {
  const input = { name: ' Ирина ', email: 'IRINA@example.test', title: 'Аналитик', skills: ['SQL', ' SQL '], notes: '' };
  assert.deepEqual(resumeInput(input), { ...input, name: 'Ирина', email: 'irina@example.test', skills: ['SQL'] });
  assert.throws(() => resumeInput({ ...input, email: 'irina' }), { status: 400 });
  assert.throws(() => resumeInput({ ...input, skills: Array(21).fill('SQL') }), { status: 400 });
});

test('вакансия требует компанию и ограничивает длину описания', () => {
  const valid = { title: 'Аналитик', company: 'Вектор', location: 'Москва', description: '' };
  assert.deepEqual(vacancyInput(valid), valid);
  assert.throws(() => vacancyInput({ ...valid, company: ' ' }), { status: 400 });
  assert.throws(() => vacancyInput({ ...valid, description: 'а'.repeat(2001) }), { status: 400 });
});

test('смена статуса допускает только явно определённые переходы', () => {
  for (const [from, to] of [['NEW', 'REVIEW'], ['REVIEW', 'INTERVIEW'], ['INTERVIEW', 'HIRED'], ['NEW', 'REJECTED']]) {
    assert.doesNotThrow(() => checkTransition(from, to));
  }
  for (const [from, to] of [['NEW', 'HIRED'], ['HIRED', 'REVIEW'], ['REJECTED', 'NEW'], ['REVIEW', 'REVIEW']]) {
    assert.throws(() => checkTransition(from, to), { status: 409 });
  }
  assert.throws(() => applicationStatus('constructor'), { status: 400 });
});

test('принимается только шестнадцатеричный ObjectId', () => {
  assert.equal(identifier('507f1f77bcf86cd799439011'), '507f1f77bcf86cd799439011');
  for (const invalid of ['../items', {}, '', 10]) assert.throws(() => identifier(invalid), { status: 400 });
});
