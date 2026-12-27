import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearFilters } from '../public/workspace/domain.js';
import { readNavigation, writeNavigation } from '../public/workspace/navigation.js';

test('default navigation serializes to an empty query', () => {
  const initial = readNavigation('');
  assert.deepEqual(initial, {
    projectId: null,
    projectPage: 1,
    projectSearch: '',
    taskPage: 1,
    filters: clearFilters(),
    view: 'list',
  });
  assert.equal(writeNavigation(initial), '');
});

test('a project, both pagination states, filters and view round trip', () => {
  const state = {
    project: { id: 93, name: 'Not the query parameter' },
    projectPage: 2,
    projectSearch: 'Ação + B',
    taskPage: 3,
    filters: {
      search: 'quantidade & prazo',
      status: 'in_progress',
      priority: 'urgent',
      assignee_id: 61,
      tag: 'interface',
    },
    view: 'schedule',
  };
  const decoded = readNavigation(writeNavigation(state));
  assert.deepEqual(decoded, {
    projectId: 93,
    projectPage: 2,
    projectSearch: state.projectSearch,
    taskPage: 3,
    filters: state.filters,
    view: 'schedule',
  });
  assert.equal(writeNavigation(state).includes(state.project.name), false);
});

test('switching to the board serializes the view without redundant default parameters', () => {
  const query = writeNavigation({ ...readNavigation(''), view: 'board' });
  assert.deepEqual([...new URLSearchParams(query)], [['view', 'board']]);
  assert.equal(readNavigation(query).view, 'board');
});

test('malformed links reject negative pages, enum pollution and overlong searches', () => {
  const read = readNavigation(new URLSearchParams({
    project: '-4',
    projects_page: '0',
    page: '9007199254740992',
    project_search: ' ' + 'x'.repeat(240) + ' ',
    assignee_id: '2e4',
    status: '__proto__',
    priority: 'constructor',
    view: 'toString',
  }).toString());
  assert.equal(read.projectId, null);
  assert.equal(read.projectPage, 1);
  assert.equal(read.taskPage, 1);
  assert.equal(read.projectSearch.length, 200);
  assert.equal(read.view, 'list');
  assert.deepEqual(read.filters, clearFilters());
});
