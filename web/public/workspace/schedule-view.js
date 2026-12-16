import { node } from './dom.js';
import { overdue, PRIORITIES, STATUSES } from './domain.js';
import { dateAttribute, shortDate, taskSchedule } from './schedule.js';
import { ownerLabel } from './views.js';

function scheduleItem(task, user, onOpen, now) {
  const late = overdue(task, now);
  const status = STATUSES[task.status];
  return node('li', { class: 'schedule-item' },
    node('div', { class: 'schedule-task' },
      node('span', { class: 'record-id' }, 'TF-' + task.id),
      node('button', {
        id: 'open-task-' + task.id,
        class: 'task-link',
        type: 'button',
        onclick: () => onOpen(task.id),
      }, task.title),
    ),
    node('div', { class: 'schedule-meta badge-list' },
      node('span', { class: 'badge status-' + task.status }, status),
      node('span', { class: 'badge priority-' + task.priority }, PRIORITIES[task.priority]),
      node('span', { class: 'badge' }, ownerLabel(task.assignee_id, user)),
      late && node('span', { class: 'badge badge-warm' }, 'Atrasada'),
    ),
  );
}

function scheduleDay(day, context) {
  const { range, user, onOpen, now } = context;
  return node('div', { class: 'schedule-day' },
    day.date && node('h4', {},
      node('time', { datetime: dateAttribute(day.date) }, shortDate(day.date)),
    ),
    node('ul', { class: 'schedule-items', 'aria-label': day.date ? undefined : range },
      day.items.map((task) => scheduleItem(task, user, onOpen, now)),
    ),
  );
}

export function scheduleView(tasks, user, onOpen) {
  const now = new Date();
  return node('div', { class: 'schedule' },
    node('p', { class: 'schedule-note' }, 'Prazos em UTC · somente tarefas da página atual.'),
    taskSchedule(tasks, now).filter(({ total }) => total > 0).map(({ key, label, days, total }) =>
      node('section', { class: 'schedule-range range-' + key, 'aria-label': label },
        node('h3', {}, label, node('span', { class: 'badge' }, String(total))),
        days.map((day) => scheduleDay(day, { range: label, user, onOpen, now })),
      ),
    ),
  );
}
