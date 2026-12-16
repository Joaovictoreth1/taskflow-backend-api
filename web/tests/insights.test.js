import assert from 'node:assert/strict';
import { test } from 'node:test';
import { breakdown, filterForInsight, formatInsightCount, insightRows } from '../public/workspace/insights.js';

test('orders summary rows according to known statuses and priorities', () => {
  const { status, priority } = insightRows({
    tasks_by_status: { done: 3, todo: 1, in_progress: 0, archived: 4 },
    tasks_by_priority: { low: 1, high: 2, medium: 0, urgent: 1 },
  });
  assert.deepEqual(status.map(({ key, count, proportion }) => [key, count, proportion]), [
    ['todo', 1, 0.25],
    ['in_progress', 0, 0],
    ['done', 3, 0.75],
  ]);
  assert.deepEqual(priority.map(({ key, proportion }) => [key, proportion]), [
    ['low', 0.25],
    ['medium', 0],
    ['high', 0.5],
    ['urgent', 0.25],
  ]);
});

test('does not divide by zero or publish proportions for malformed values', () => {
  const entries = { a: 'Alpha', b: 'Beta', c: 'Gamma', d: 'Delta' };
  const rows = breakdown(entries, { a: -1, b: Infinity, c: '2', d: 0 });
  assert.equal(rows.length, 4);
  for (const row of rows) {
    assert.equal(row.count, 0);
    assert.equal(row.proportion, 0);
    assert.equal(row.label, entries[row.key]);
  }
});

test('only a supported metric and value are converted to a task filter', () => {
  assert.deepEqual(filterForInsight('status', 'done'), {
    metric: 'status',
    key: 'done',
    label: 'Concluída',
  });
  assert.equal(filterForInsight('status', 'urgent'), null);
  assert.equal(filterForInsight('priority', 'constructor'), null);
  assert.equal(filterForInsight('unknown', 'urgent'), null);
  assert.equal(formatInsightCount(1), '1 tarefa');
  assert.match(formatInsightCount(20000), /20.000 tarefas/);
});
