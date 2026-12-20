import { parseDate } from './domain.js';

const millisecondsPerDay = 86_400_000;
const dayFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

export const SCHEDULE_RANGES = Object.freeze({
  past: 'Dias anteriores',
  today: 'Hoje',
  week: 'Próximos sete dias',
  later: 'Mais adiante',
  none: 'Sem prazo',
});

export function utcDay(date) {
  return Math.floor(date.getTime() / millisecondsPerDay);
}

export function classifyDeadline(date, today) {
  if (!date) return 'none';
  const distance = utcDay(date) - today;
  if (distance < 0) return 'past';
  if (distance === 0) return 'today';
  if (distance <= 7) return 'week';
  return 'later';
}

function compareSchedules(left, right) {
  if (!left.date && !right.date) return right.task.id - left.task.id;
  if (!left.date) return 1;
  if (!right.date) return -1;
  return left.date - right.date || right.task.id - left.task.id;
}

function groupByDay(items) {
  const groups = new Map();
  for (const { date, task } of items) {
    const key = date ? utcDay(date) : null;
    if (!groups.has(key)) {
      groups.set(key, {
        date: date ? new Date(key * millisecondsPerDay) : null,
        items: [],
      });
    }
    groups.get(key).items.push(task);
  }
  return [...groups.values()];
}

export function taskSchedule(tasks, now = new Date()) {
  const today = utcDay(now);
  const groups = Object.fromEntries(Object.keys(SCHEDULE_RANGES).map((range) => [range, []]));
  const ordered = tasks.map((task) => ({ date: parseDate(task.due_date), task })).sort(compareSchedules);
  for (const item of ordered) groups[classifyDeadline(item.date, today)].push(item);
  return Object.entries(groups).map(([key, items]) => ({
    key,
    label: SCHEDULE_RANGES[key],
    days: groupByDay(items),
    total: items.length,
  }));
}

export function shortDate(date) {
  return dayFormatter.format(date);
}

export function dateAttribute(date) {
  return date.toISOString().slice(0, 10);
}
