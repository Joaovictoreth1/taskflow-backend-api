import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowed,
  clearFilters,
  formatDue,
  formatTimestamp,
  groupTaskPage,
  matchesTask,
  metricsOf,
  overdue,
  pageOf,
  parseDate,
  positiveId,
  projectData,
  queryString,
  readFilters,
  STATUSES,
  taskData,
  tasksCsv,
} from '../public/workspace/domain.js';

const fixture = {
  id: 24,
  project_id: 1,
  title: 'Revisar o plano',
  description: 'Registrar uma decisão',
  status: 'in_progress',
  priority: 'urgent',
  assignee_id: 3,
  due_date: '2026-02-02T23:59:59',
  tags: [{ id: 9, name: 'revisao' }],
};

const form = (entries) => new URLSearchParams(entries);

test('query strings omit empty values but retain false and zero', () => {
  assert.equal(
    queryString({ page: 3, search: 'ação + prazo', skip: 0, empty: '', missing: null, unset: undefined, flag: false }),
    '?page=3&search=a%C3%A7%C3%A3o+%2B+prazo&skip=0&flag=false',
  );
  assert.equal(queryString({ keyword: '' }), '');
});

test('filter parsing normalizes whitespace and checks enum fields', () => {
  assert.deepEqual(readFilters(form({
    search: '   mudança  ',
    status: 'done',
    priority: 'unknown',
    tag: ' REVISÃO ',
    assignee_id: '003',
  })), {
    search: 'mudança',
    status: 'done',
    priority: '',
    assignee_id: 3,
    tag: 'revisão',
  });
});

test('filter limits mirror the search and tag inputs', () => {
  const result = readFilters(form({ search: 'x'.repeat(400), tag: 'A'.repeat(60) }));
  assert.equal(result.search.length, 300);
  assert.equal(result.tag, 'a'.repeat(50));
  assert.equal(result.assignee_id, '');
});

test('clearing filters returns an independent state', () => {
  const one = clearFilters();
  one.status = 'done';
  const another = clearFilters();
  assert.equal(another.status, '');
  assert.notEqual(one, another);
});

test('options cannot select inherited properties', () => {
  assert.equal(allowed(STATUSES, 'done', 'todo'), 'done');
  assert.equal(allowed(STATUSES, 'constructor', 'todo'), 'todo');
  assert.equal(allowed(STATUSES, null, 'todo'), 'todo');
});

test('assignee IDs reject zero, decimals, signs and unsafe integers', () => {
  for (const value of ['0', '-1', '1.8', '+1', '9007199254740992', '', '1e2', null, ' 1 ']) {
    assert.equal(positiveId(value), null, String(value));
  }
  assert.equal(positiveId('12345'), 12345);
  assert.equal(positiveId(5), 5);
});

test('task editor sends API enum values, ID and end-of-day UTC deadline', () => {
  assert.deepEqual(taskData(form({
    title: '  Tarefa importante ',
    description: '  Conferir  ',
    status: 'done',
    priority: 'low',
    due_date: '2026-02-08',
    assignee_id: '42',
  })), {
    title: 'Tarefa importante',
    description: 'Conferir',
    status: 'done',
    priority: 'low',
    due_date: '2026-02-08T23:59:59.999Z',
    assignee_id: 42,
  });
});

test('task editor can remove an assignee and a deadline explicitly', () => {
  assert.deepEqual(taskData(form({ title: 'Tarefa', status: 'wrong' })), {
    title: 'Tarefa',
    description: '',
    status: 'todo',
    priority: 'medium',
    due_date: null,
    assignee_id: null,
  });
});

test('project submission trims visible fields', () => {
  assert.deepEqual(projectData(form({ name: '  Teste ', description: ' A  B  ' })), {
    name: 'Teste',
    description: 'A  B',
  });
});

test('naive API ISO timestamps are treated as UTC and explicit zones are preserved', () => {
  assert.equal(parseDate('2026-02-03T01:00:00').toISOString(), '2026-02-03T01:00:00.000Z');
  assert.equal(parseDate('2026-02-02T22:00:00-03:00').toISOString(), '2026-02-03T01:00:00.000Z');
  assert.equal(parseDate('bad timestamp'), null);
  assert.equal(parseDate(null), null);
  assert.equal(formatDue(null), 'Sem prazo');
  assert.equal(formatTimestamp(null), 'Data indisponível');
  assert.match(formatDue('2026-02-02T23:59:59Z'), /2.*fev.*2026/i);
});

test('completed items and missing deadlines are not overdue', () => {
  const now = new Date('2026-02-03T00:00:00Z');
  assert.equal(overdue(fixture, now), true);
  assert.equal(overdue({ ...fixture, status: 'done' }, now), false);
  assert.equal(overdue({ ...fixture, due_date: null }, now), false);
  assert.equal(overdue(fixture, new Date('2026-02-02T23:59:59Z')), false);
});

test('task predicates combine search, project, assignee, tag, status and priority', () => {
  const filters = {
    search: 'DECISÃO',
    project_id: '1',
    assignee_id: 3,
    status: 'in_progress',
    priority: 'urgent',
    tag: 'revisao',
  };
  assert.equal(matchesTask(fixture, filters), true);
  for (const [key, value] of Object.entries({
    search: 'absent', project_id: 2, assignee_id: 1, status: 'done', priority: 'high', tag: 'other',
  })) {
    assert.equal(matchesTask(fixture, { ...filters, [key]: value }), false, key);
  }
  assert.equal(matchesTask(fixture, { search: 'revisar' }), true);
});

test('page envelope reports the final partial page and handles empty results', () => {
  assert.deepEqual(pageOf(['a', 'b', 'c', 'd', 'e'], 3, 2), {
    items: ['e'], total: 5, page: 3, size: 2, pages: 3,
  });
  assert.deepEqual(pageOf([], 1), { items: [], total: 0, page: 1, size: 12, pages: 0 });
});

test('metrics break down status and priority and calculate a bounded completion rate', () => {
  const now = new Date('2026-02-03T00:00:00Z');
  const second = { ...fixture, id: 2, status: 'done', priority: 'medium' };
  const third = { ...fixture, id: 3, status: 'todo', priority: 'medium', due_date: null };
  assert.deepEqual(metricsOf([fixture, second, third], now), {
    total_tasks: 3,
    completed_tasks: 1,
    in_progress_tasks: 1,
    todo_tasks: 1,
    overdue_tasks: 1,
    completion_rate_percent: 33.3,
    tasks_by_priority: { low: 0, medium: 2, high: 0, urgent: 1 },
    tasks_by_status: { todo: 1, in_progress: 1, done: 1 },
  });
  assert.equal(metricsOf([], now).completion_rate_percent, 0);
});

test('board preserves page order within its three lanes', () => {
  const second = { ...fixture, id: 76, status: 'todo' };
  const third = { ...fixture, id: 77 };
  assert.deepEqual(groupTaskPage([fixture, second, third]), {
    todo: [second],
    in_progress: [fixture, third],
    done: [],
  });
});

test('CSV preserves the full export header even with no tasks', () => {
  assert.equal(tasksCsv([]),
    '\uFEFF"ID","Projeto","Título","Descrição","Status","Prioridade","Prazo","Responsável"\r\n');
});

test('CSV quotes delimiters and neutralizes cells that could become formulas', () => {
  const data = tasksCsv([{ ...fixture, title: ' =1+1', description: 'uma, "outra"\nlinha', assignee_id: null }]);
  assert.ok(data.startsWith('\uFEFF"ID","Projeto"'));
  assert.match(data, /"' =1\+1"/);
  assert.match(data, /"uma, ""outra""\nlinha"/);
  assert.ok(data.endsWith(',""\r\n'));
  for (const value of ['+1', '-1', '@SUM(1)', '\ttexto', '\ntexto']) {
    assert.ok(tasksCsv([{ ...fixture, title: value }]).includes('"' + "'" + value + '"'));
  }
});
