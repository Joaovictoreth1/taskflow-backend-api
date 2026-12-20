export const STATUSES = Object.freeze({
  todo: 'A fazer',
  in_progress: 'Em andamento',
  done: 'Concluída',
});

export const PRIORITIES = Object.freeze({
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
  urgent: 'Urgente',
});

export const TASK_FILTERS = Object.freeze({
  search: '',
  status: '',
  priority: '',
  assignee_id: '',
  tag: '',
});

export const PAGE_SIZE = 12;

export function queryString(values) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && value !== '') {
      params.set(name, String(value));
    }
  }
  const query = params.toString();
  return query ? '?' + query : '';
}

export function clearFilters() {
  return { ...TASK_FILTERS };
}

export function readFilters(values) {
  return {
    search: String(values.get('search') ?? '').trim().slice(0, 300),
    status: allowed(STATUSES, values.get('status'), ''),
    priority: allowed(PRIORITIES, values.get('priority'), ''),
    assignee_id: positiveId(values.get('assignee_id')) ?? '',
    tag: String(values.get('tag') ?? '').trim().toLowerCase().slice(0, 50),
  };
}

export function allowed(entries, value, fallback) {
  return typeof value === 'string' && Object.hasOwn(entries, value) ? value : fallback;
}

export function positiveId(value) {
  if (!/^\d+$/.test(String(value))) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function taskData(values) {
  const due = String(values.get('due_date') ?? '');
  return {
    title: String(values.get('title') ?? '').trim(),
    description: String(values.get('description') ?? '').trim(),
    status: allowed(STATUSES, values.get('status'), 'todo'),
    priority: allowed(PRIORITIES, values.get('priority'), 'medium'),
    due_date: due ? new Date(due + 'T23:59:59.999Z').toISOString() : null,
    assignee_id: positiveId(values.get('assignee_id')),
  };
}

export function projectData(values) {
  return {
    name: String(values.get('name') ?? '').trim(),
    description: String(values.get('description') ?? '').trim(),
  };
}

export function parseDate(value) {
  if (!value || typeof value !== 'string') return null;
  const date = new Date(value.endsWith('Z') || /[+-]\d\d:\d\d$/.test(value) ? value : value + 'Z');
  return Number.isFinite(date.getTime()) ? date : null;
}

const dateFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', dateStyle: 'medium' });
const timeFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' });

export function formatDue(value) {
  const date = parseDate(value);
  return date ? dateFormat.format(date) : 'Sem prazo';
}

export function formatTimestamp(value) {
  const date = parseDate(value);
  return date ? timeFormat.format(date) : 'Data indisponível';
}

export function overdue(task, now = new Date()) {
  const date = parseDate(task.due_date);
  return task.status !== 'done' && date !== null && date < now;
}

export function pageOf(items, page, size = PAGE_SIZE) {
  const start = (page - 1) * size;
  return {
    items: items.slice(start, start + size),
    total: items.length,
    page,
    size,
    pages: Math.ceil(items.length / size),
  };
}

export function matchesTask(task, filters) {
  const query = filters.search?.toLowerCase();
  return (!query || task.title.toLowerCase().includes(query) || task.description.toLowerCase().includes(query))
    && (!filters.status || task.status === filters.status)
    && (!filters.priority || task.priority === filters.priority)
    && (!filters.project_id || task.project_id === Number(filters.project_id))
    && (!filters.assignee_id || task.assignee_id === Number(filters.assignee_id))
    && (!filters.tag || task.tags.some((tag) => tag.name === filters.tag));
}

export function metricsOf(tasks, now = new Date()) {
  const status = { todo: 0, in_progress: 0, done: 0 };
  const priority = { low: 0, medium: 0, high: 0, urgent: 0 };
  let late = 0;
  for (const task of tasks) {
    if (Object.hasOwn(status, task.status)) status[task.status]++;
    if (Object.hasOwn(priority, task.priority)) priority[task.priority]++;
    if (overdue(task, now)) late++;
  }
  return {
    total_tasks: tasks.length,
    completed_tasks: status.done,
    in_progress_tasks: status.in_progress,
    todo_tasks: status.todo,
    overdue_tasks: late,
    completion_rate_percent: tasks.length ? Math.round(status.done / tasks.length * 1000) / 10 : 0,
    tasks_by_priority: priority,
    tasks_by_status: status,
  };
}

export function groupTaskPage(tasks) {
  const groups = { todo: [], in_progress: [], done: [] };
  for (const task of tasks) {
    if (Object.hasOwn(groups, task.status)) groups[task.status].push(task);
  }
  return groups;
}

function csvCell(value) {
  let text = String(value ?? '');
  if (/^\s*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function tasksCsv(tasks) {
  const rows = [['ID', 'Projeto', 'Título', 'Descrição', 'Status', 'Prioridade', 'Prazo', 'Responsável']];
  for (const task of tasks) {
    rows.push([
      task.id, task.project_id, task.title, task.description, STATUSES[task.status],
      PRIORITIES[task.priority], task.due_date, task.assignee_id,
    ]);
  }
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
