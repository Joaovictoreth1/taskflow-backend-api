import { PRIORITIES, STATUSES } from './domain.js';

const locale = new Intl.NumberFormat('pt-BR');

export function breakdown(entries, totals) {
  const values = Object.entries(entries).map(([key, label]) => ({
    key,
    label,
    count: Number.isSafeInteger(totals?.[key]) && totals[key] > 0 ? totals[key] : 0,
  }));
  const total = values.reduce((sum, item) => sum + item.count, 0);
  return values.map((item) => ({
    ...item,
    proportion: total > 0 ? item.count / total : 0,
  }));
}

export function insightRows(metrics) {
  return {
    status: breakdown(STATUSES, metrics.tasks_by_status),
    priority: breakdown(PRIORITIES, metrics.tasks_by_priority),
  };
}

export function filterForInsight(metric, key) {
  const labels = metric === 'status' ? STATUSES : metric === 'priority' ? PRIORITIES : null;
  if (!labels || !Object.hasOwn(labels, key)) return null;
  return { metric, key, label: labels[key] };
}

export function formatInsightCount(count) {
  return locale.format(count) + (count === 1 ? ' tarefa' : ' tarefas');
}
