import { button, empty, node } from './dom.js';
import { formatDue, formatTimestamp, groupTaskPage, overdue, PRIORITIES, STATUSES } from './domain.js';

const number = new Intl.NumberFormat('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });

export function ownerLabel(id, user) {
  if (id == null) return 'Sem responsável';
  if (user?.id === id) return 'Você · #' + id;
  return 'Responsável #' + id;
}

function badge(text, style = '') {
  return node('span', { class: 'badge ' + style }, text);
}

export function metrics(data) {
  const cards = [
    ['Projetos', data.total_projects, 'Espaços cadastrados', ''],
    ['Tarefas', data.total_tasks, number.format(data.in_progress_tasks) + ' em andamento', ''],
    ['Conclusão', percent.format(data.completion_rate_percent / 100), number.format(data.completed_tasks) + ' concluídas', 'metric-green'],
    ['Atrasadas', data.overdue_tasks, 'Ainda não concluídas', 'metric-warm'],
  ];
  return node('dl', { class: 'metrics' }, cards.map(([label, value, hint, style]) =>
    node('div', { class: 'metric ' + style },
      node('dt', {}, label),
      node('dd', {}, typeof value === 'number' ? number.format(value) : value,
        node('span', { class: 'metric-hint' }, hint)),
    )));
}

export function projects(data, selected, onSelect, search, onClear) {
  const all = button('Todas as tarefas', () => onSelect(null), 'quiet', {
    'aria-pressed': String(!selected), class: 'button project-link all-projects',
  });
  if (!data.items.length) {
    return node('div', { class: 'project-list' }, all, empty(
      search ? 'Nenhum projeto encontrado' : 'Nenhum projeto ainda',
      search ? 'Tente outro nome.' : 'Crie um projeto para organizar suas tarefas.',
      search ? button('Limpar busca', onClear, 'quiet') : null,
    ));
  }
  const items = data.items.map((project) => node('li', {},
    node('button', {
      type: 'button', class: 'project-link', 'aria-pressed': String(selected?.id === project.id),
      onclick: () => onSelect(project),
    },
    node('span', { class: 'project-ident', 'aria-hidden': 'true' }, '#' + project.id),
    node('span', { class: 'project-name' }, project.name),
    node('span', { class: 'project-total' }, project.tasks.length + (project.tasks.length === 1 ? ' tarefa' : ' tarefas')),
    )));
  return node('div', { class: 'project-list' }, all, node('ul', {}, items));
}

export function projectDetails(project, stats, actions) {
  return node('div', { class: 'project-details' },
    node('div', {},
      node('p', { class: 'detail-copy' }, project.description || 'Este projeto ainda não tem uma descrição.'),
      stats && node('div', { class: 'completion' },
        node('label', {}, percent.format(stats.completion_rate_percent / 100) + ' concluído',
          node('progress', { max: 100, value: stats.completion_rate_percent })),
        node('span', {}, stats.completed_tasks + ' de ' + stats.total_tasks + ' tarefas'),
      ),
    ),
    node('div', { class: 'form-actions' },
      button('Editar projeto', actions.edit, 'quiet'),
      button('Excluir projeto', actions.remove, 'danger'),
    ),
  );
}

function taskCard(task, user, onOpen) {
  const due = task.due_date
    ? badge((overdue(task) ? 'Atrasada · ' : '') + formatDue(task.due_date), overdue(task) ? 'badge-warm' : '')
    : null;
  return node('article', { class: 'task-card' },
    node('div', { class: 'task-top' },
      node('span', { class: 'record-id' }, 'TF-' + task.id),
      badge(PRIORITIES[task.priority], 'priority-' + task.priority),
    ),
    node('h3', {},
      node('button', { id: 'open-task-' + task.id, class: 'task-link', type: 'button', onclick: () => onOpen(task.id) }, task.title),
    ),
    task.description && node('p', { class: 'card-description' }, task.description),
    node('div', { class: 'badge-list' },
      badge(STATUSES[task.status], 'status-' + task.status),
      due,
      badge(ownerLabel(task.assignee_id, user)),
    ),
    task.tags.length > 0 && node('ul', { class: 'badge-list tag-list', 'aria-label': 'Etiquetas' },
      task.tags.map((tag) => node('li', { class: 'badge badge-tag' }, tag.name)),
    ),
  );
}

export function taskList(tasks, mode, user, onOpen) {
  if (mode === 'list') {
    return node('ul', { class: 'task-list' }, tasks.map((task) =>
      node('li', {}, taskCard(task, user, onOpen)),
    ));
  }
  const groups = groupTaskPage(tasks);
  return node('div', { class: 'board' },
    Object.entries(STATUSES).map(([key, title]) => node('section', { class: 'board-column', 'aria-label': title },
      node('h3', { class: 'board-heading' }, title, node('span', {}, groups[key].length)),
      groups[key].length
        ? node('ul', { class: 'task-list' }, groups[key].map((task) => node('li', {}, taskCard(task, user, onOpen))))
        : node('p', { class: 'column-empty' }, 'Sem tarefas nesta página.'),
    )),
  );
}

export function taskMetadata(task, user) {
  return node('dl', { class: 'task-meta' },
    [
      ['Registro', 'TF-' + task.id + ' · Projeto #' + task.project_id],
      ['Status', STATUSES[task.status]],
      ['Prioridade', PRIORITIES[task.priority]],
      ['Prazo', formatDue(task.due_date)],
      ['Responsável', ownerLabel(task.assignee_id, user)],
    ].map(([label, value]) => node('div', {}, node('dt', {}, label), node('dd', {}, value))),
  );
}

export function thread(items, user, onRemove) {
  if (!items.length) return node('p', { class: 'message' }, 'Ainda não há comentários nesta tarefa.');
  return node('ol', { class: 'thread' }, items.map((comment) =>
    node('li', {},
      node('div', { class: 'comment-head' },
        node('strong', {}, comment.author_name),
        node('time', { datetime: comment.created_at }, formatTimestamp(comment.created_at)),
      ),
      node('p', {}, comment.content),
      user?.id === comment.user_id
        ? button('Excluir meu comentário', () => onRemove(comment), 'danger')
        : null,
    ),
  ));
}
