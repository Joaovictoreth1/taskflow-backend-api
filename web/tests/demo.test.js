import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDemo } from '../public/workspace/demo.js';

function storage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
  };
}

const sample = {
  title: 'Preparar cenário local',
  description: 'Traçar os próximos passos',
  priority: 'medium',
  status: 'todo',
  assignee_id: 1,
  due_date: null,
};

test('demo changes persist in this store but cannot leak into another session store', async () => {
  const browser = storage();
  const first = createDemo({ storage: browser });
  const created = await first.saveProject(null, { name: 'Local', description: 'Somente demo' });
  assert.equal(created.tasks.length, 0);
  assert.equal(created.owner_id, first.user.id);

  const task = await first.saveTask(created.id, null, sample);
  const next = createDemo({ storage: browser });
  assert.equal((await next.project(created.id)).tasks[0].id, task.id);
  assert.equal((await next.tasks({ search: 'cenário local' })).total, 1);
  const outsider = createDemo({ storage: storage() });
  await assert.rejects(outsider.project(created.id), { status: 404 });
});

test('demo retains task IDs during edits, and clearing an assignee removes the match', async () => {
  const demo = createDemo();
  const tasks = await demo.tasks({ assignee_id: 1, project_id: 1 });
  const task = tasks.items[0];
  const edited = await demo.saveTask(1, task.id, { assignee_id: null });
  assert.equal(edited.id, task.id);
  assert.equal(edited.assignee_id, null);
  const next = await demo.tasks({ assignee_id: 1, project_id: 1 });
  assert.equal(next.total, tasks.total - 1);
});

test('deleting one project removes only its tasks and their comments', async () => {
  const demo = createDemo();
  const project = await demo.saveProject(null, { name: 'Temporary', description: '' });
  const task = await demo.saveTask(project.id, null, sample);
  await demo.addComment(task.id, 'não persiste após a exclusão');
  await demo.deleteProject(project.id);
  await assert.rejects(demo.task(task.id), { status: 404 });
  await assert.rejects(demo.comments(task.id), { status: 404 });
  assert.ok((await demo.projects()).total >= 3);
  assert.ok((await demo.tasks({})).total > 0);
});

test('demo does not let a comment be removed from an unrelated task', async () => {
  const demo = createDemo();
  const comment = await demo.addComment(2, 'Comentário de teste');
  assert.equal(comment.author_name, demo.user.username);
  await assert.rejects(demo.deleteComment(1, comment.id), { status: 404 });
  assert.ok((await demo.comments(2)).some(({ id }) => id === comment.id));
  await demo.deleteComment(2, comment.id);
  assert.ok((await demo.comments(2)).every(({ id }) => id !== comment.id));
});

test('labels are returned by value, and adding one twice never duplicates it', async () => {
  const demo = createDemo();
  const tag = await demo.saveTag({ name: 'bloqueado', color: '#ffaa33' });
  await assert.rejects(demo.saveTag({ name: 'bloqueado', color: '#aaaaaa' }), { status: 400 });
  const tagged = await demo.taskTag(1, tag.id, true);
  const again = await demo.taskTag(1, tag.id, true);
  assert.equal(again.tags.filter(({ id }) => id === tag.id).length, 1);
  tagged.tags.length = 0;
  assert.equal((await demo.task(1)).tags.length, again.tags.length);
  await demo.taskTag(1, tag.id, false);
  assert.equal((await demo.tasks({ tag: tag.name })).total, 0);
});

test('analytics update after a task moves to done', async () => {
  const demo = createDemo();
  const before = await demo.analytics();
  await demo.saveTask(1, 2, { status: 'done' });
  const after = await demo.analytics();
  assert.equal(after.total_projects, before.total_projects);
  assert.equal(after.total_tasks, before.total_tasks);
  assert.equal(after.completed_tasks, before.completed_tasks + 1);
});

test('unavailable browser storage leaves the demo usable in memory', async () => {
  const browser = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
  };
  const demo = createDemo({ storage: browser });
  const created = await demo.saveProject(null, { name: 'Kept in memory', description: '' });
  assert.equal((await demo.project(created.id)).name, 'Kept in memory');
});

test('corrupt saved data falls back to the supplied example records', async () => {
  for (const value of ['invalid JSON', '{"version":2}', '{"version":1,"projects":[]}']) {
    const demo = createDemo({ storage: { getItem: () => value } });
    assert.ok((await demo.projects()).total > 0);
  }
});
