import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyDeadline, dateAttribute, shortDate, taskSchedule, utcDay } from '../public/workspace/schedule.js';

const now = new Date('2026-12-29T23:05:00Z');

function task(id, due_date, status = 'todo') {
  return { id, title: 'Tarefa ' + id, status, due_date };
}

test('an empty schedule returns every bucket in display order without phantom days', () => {
  const buckets = taskSchedule([], now);
  assert.deepEqual(buckets.map(({ key }) => key), ['past', 'today', 'week', 'later', 'none']);
  assert.ok(buckets.every(({ total, days }) => total === 0 && days.length === 0));
});

test('classifies whole UTC days across the December–January boundary', () => {
  const today = utcDay(now);
  const checks = [
    [new Date('2026-12-28T23:59:00Z'), 'past'],
    [new Date('2026-12-29T00:00:00Z'), 'today'],
    [new Date('2026-12-30T00:00:00Z'), 'week'],
    [new Date('2027-01-05T23:59:59Z'), 'week'],
    [new Date('2027-01-06T00:00:00Z'), 'later'],
    [null, 'none'],
  ];
  for (const [date, expected] of checks) {
    assert.equal(classifyDeadline(date, today), expected, String(date));
  }
});

test('groups tasks by the UTC date rather than by a timestamp offset', () => {
  const tasks = [
    task(1, '2026-12-30T00:00:00Z'),
    task(2, '2026-12-29T21:30:00-03:00'),
    task(3, '2026-12-29T21:30:00'),
  ];
  const [past, today, week] = taskSchedule(tasks, now);
  assert.equal(past.total, 0);
  assert.equal(today.total, 1);
  assert.equal(today.days[0].items[0].id, 3);
  assert.equal(week.total, 2);
  assert.equal(week.days.length, 1);
  assert.deepEqual(week.days[0].items.map(({ id }) => id), [1, 2]);
  assert.equal(dateAttribute(week.days[0].date), '2026-12-30');
  assert.match(shortDate(week.days[0].date), /30.*dez/);
});

test('orders date groups and tie breaks by newer record ID without mutating input', () => {
  const tasks = Object.freeze([
    task(1, '2027-01-03T00:00:00Z'),
    task(2, '2027-01-02T00:00:00Z'),
    task(3, '2027-01-02T00:00:00Z'),
  ]);
  const [, , week] = taskSchedule(tasks, now);
  assert.deepEqual(week.days.map(({ date }) => dateAttribute(date)), ['2027-01-02', '2027-01-03']);
  assert.deepEqual(week.days[0].items.map(({ id }) => id), [3, 2]);
  assert.deepEqual(tasks.map(({ id }) => id), [1, 2, 3]);
});

test('invalid and missing deadlines are grouped together without dropping completed tasks', () => {
  const tasks = [
    task(1, null, 'done'),
    task(2, 'invalid'),
    task(3, '2026-12-25T22:00:00Z', 'done'),
  ];
  const [past, today, week, later, none] = taskSchedule(tasks, now);
  assert.deepEqual([past.total, today.total, week.total, later.total, none.total], [1, 0, 0, 0, 2]);
  assert.equal(none.days[0].date, null);
  assert.deepEqual(none.days[0].items.map(({ id }) => id), [2, 1]);
  assert.equal(past.days[0].items[0].status, 'done');
});
