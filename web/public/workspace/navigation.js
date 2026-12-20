import { allowed, positiveId, queryString, readFilters } from './domain.js';

const views = { list: true, board: true, schedule: true };

export function readNavigation(search) {
  const values = new URLSearchParams(search);
  return {
    projectId: positiveId(values.get('project')),
    projectPage: positiveId(values.get('projects_page')) ?? 1,
    projectSearch: (values.get('project_search') ?? '').trim().slice(0, 200),
    taskPage: positiveId(values.get('page')) ?? 1,
    filters: readFilters(values),
    view: allowed(views, values.get('view'), 'list'),
  };
}

export function writeNavigation(state) {
  return queryString({
    project: state.project?.id,
    projects_page: state.projectPage > 1 ? state.projectPage : null,
    project_search: state.projectSearch,
    page: state.taskPage > 1 ? state.taskPage : null,
    ...state.filters,
    view: state.view !== 'list' ? state.view : null,
  });
}
