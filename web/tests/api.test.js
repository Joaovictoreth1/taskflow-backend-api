import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError, createApi } from '../public/workspace/api.js';

function fixture(respond) {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, ...options });
    return respond(url, options);
  };
  return { calls, fetcher };
}

const object = (data, status = 200) => Response.json(data, { status });

test('health requires the expected JSON, not an arbitrary static HTTP 200', async () => {
  for (const response of [
    () => new Response('<html></html>'),
    () => object({ status: 'ok' }),
    () => object({ detail: 'Unavailable' }, 503),
    () => new Response('{', { headers: { 'Content-Type': 'application/json' } }),
    () => { throw new TypeError('Network error'); },
  ]) {
    const api = createApi(fixture(response));
    assert.equal(await api.healthy(), false);
  }
  const transport = fixture(() => object({ status: 'healthy' }));
  assert.equal(await createApi(transport).healthy(), true);
  assert.equal(transport.calls[0].url, '/health');
  assert.equal(transport.calls[0].headers.Authorization, undefined);
});

test('login is JSON and the bearer token is not sent to public probes or after logout', async () => {
  const { calls, fetcher } = fixture((url) => object(url === '/auth/login'
    ? { access_token: 'example-token', user: { id: 4, username: 'visitor' } }
    : { status: 'healthy' }));
  const api = createApi({ fetcher });
  const body = { username: 'visitor', password: 'example password' };
  assert.deepEqual(await api.login(body), { id: 4, username: 'visitor' });
  await api.healthy();
  await api.me();
  api.logout();
  await api.projects({ page: 2, search: 'a+b' });
  assert.deepEqual(calls.map(({ url, method, headers }) => [url, method, headers.Authorization]), [
    ['/auth/login', 'POST', undefined],
    ['/health', 'GET', undefined],
    ['/auth/me', 'GET', 'Bearer example-token'],
    ['/projects/paginated?size=12&page=2&search=a%2Bb', 'GET', undefined],
  ]);
  assert.deepEqual(JSON.parse(calls[0].body), body);
  assert.equal(calls[0].headers['Content-Type'], 'application/json');
  assert.equal(calls[0].credentials, 'omit');
  assert.equal(calls[0].redirect, 'error');
  assert.equal(calls[1].body, undefined);
});

test('the read and write methods use FastAPI paths and resource relationships', async () => {
  const { calls, fetcher } = fixture((_, { method }) =>
    method === 'DELETE' ? new Response(null, { status: 204 }) : object({ id: 1 }),
  );
  const api = createApi({ fetcher });
  await api.project(5);
  await api.tasks({ project_id: 5, assignee_id: 8, tag: 'triagem' });
  await api.task(9);
  await api.saveProject(null, { name: 'test' });
  await api.saveProject(5, { name: 'new' });
  assert.equal(await api.deleteProject(5), null);
  await api.saveTask(5, null, { title: 'task' });
  await api.saveTask(5, 9, { assignee_id: null });
  await api.deleteTask(9);
  await api.tags();
  await api.saveTag({ name: 'test' });
  await api.taskTag(9, 1, true);
  await api.taskTag(9, 1, false);
  await api.comments(9);
  await api.addComment(9, 'comment');
  await api.deleteComment(9, 4);
  await api.analytics();
  await api.updateEmail('mail@example.invalid');
  await api.register({ username: 'visitor' });
  assert.deepEqual(calls.map(({ method, url }) => [method, url]), [
    ['GET', '/projects/5'],
    ['GET', '/tasks?size=12&project_id=5&assignee_id=8&tag=triagem'],
    ['GET', '/tasks/9'],
    ['POST', '/projects'],
    ['PATCH', '/projects/5'],
    ['DELETE', '/projects/5'],
    ['POST', '/projects/5/tasks'],
    ['PATCH', '/tasks/9'],
    ['DELETE', '/tasks/9'],
    ['GET', '/tags'],
    ['POST', '/tags'],
    ['POST', '/tasks/9/tags/1'],
    ['DELETE', '/tasks/9/tags/1'],
    ['GET', '/tasks/9/comments'],
    ['POST', '/tasks/9/comments'],
    ['DELETE', '/tasks/9/comments/4'],
    ['GET', '/analytics/overview'],
    ['PATCH', '/auth/me'],
    ['POST', '/auth/register'],
  ]);
  assert.deepEqual(JSON.parse(calls[7].body), { assignee_id: null });
  assert.deepEqual(JSON.parse(calls[14].body), { content: 'comment' });
});

test('validation errors preserve field names without overwriting inherited keys', async () => {
  const api = createApi(fixture(() => object({ detail: [
    { loc: ['body', 'title'], msg: 'Field required', type: 'missing' },
    { loc: ['body', 'description'], msg: 'String too long', type: 'string_too_long', ctx: { max_length: 20 } },
    { loc: ['body', '__proto__'], msg: 'Not a field' },
    { loc: ['body', 'constructor'], msg: 'Not a field' },
    { loc: ['body'], msg: 'Request body is missing' },
  ] }, 422)));
  await assert.rejects(api.saveTask(1, null, { description: 'nothing else' }), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 422);
    assert.deepEqual(error.fields, { title: 'Preencha este campo.', description: 'Use no máximo 20 caracteres.' });
    assert.match(error.message, /Revise/);
    return true;
  });
});

test('rate limits and upstream errors do not expose HTML or server diagnostics', async () => {
  const limited = createApi(fixture(() => new Response('secret diagnostic', { status: 429 })));
  await assert.rejects(limited.tasks({}), { status: 429, message: /Aguarde/ });
  const upstream = createApi(fixture(() => object({ detail: 'secret diagnostic' }, 503)));
  await assert.rejects(upstream.tasks({}), { status: 503, message: 'A API não conseguiu concluir esta ação.' });
});

test('an authenticated 401 invalidates the current session once', async () => {
  let expired = 0;
  const { calls, fetcher } = fixture((url) => url === '/auth/login'
    ? object({ access_token: 'example-token', user: { id: 1 } })
    : object({ detail: 'Expired' }, 401));
  const api = createApi({ fetcher, onExpired: () => expired++ });
  await api.login({ username: 'tester', password: 'example only' });
  await assert.rejects(api.me(), { status: 401 });
  await assert.rejects(api.me(), { status: 401 });
  assert.equal(expired, 1);
  assert.equal(calls[2].headers.Authorization, undefined);
});

test('a response from an old session cannot invalidate a newer sign-in', async () => {
  let oldRequest;
  let expired = 0;
  let index = 0;
  const api = createApi({
    fetcher: (url) => url === '/auth/login'
      ? object({ access_token: 'token-' + (index++), user: { id: 1 } })
      : new Promise((resolve) => { oldRequest = resolve; }),
    onExpired: () => { expired++; },
  });
  await api.login({});
  const response = api.me();
  await api.login({});
  oldRequest(object({ detail: 'Old session expired' }, 401));
  await assert.rejects(response, { status: 401 });
  assert.equal(expired, 0);
});

test('a pending private response is discarded after logout even if the next login returns the same token', async () => {
  let complete;
  const api = createApi({ fetcher: (url) => url === '/auth/login'
    ? object({ access_token: 'same-token', user: { id: 1 } })
    : new Promise((resolve) => { complete = resolve; }) });
  await api.login({});
  const pending = api.task(5);
  api.logout();
  await api.login({});
  complete(object({ id: 5, title: 'Old task' }));
  await assert.rejects(pending, { name: 'AbortError' });
});

test('failed writes are never retried and report that delivery is uncertain', async () => {
  const { calls, fetcher } = fixture(() => { throw new TypeError('Connection reset'); });
  const api = createApi({ fetcher });
  await assert.rejects(api.saveProject(null, { name: 'One attempt' }), {
    message: /operação pode ter sido concluída/,
  });
  assert.equal(calls.length, 1);
});

test('user-initiated abort is forwarded rather than presented as an API outage', async () => {
  const controller = new AbortController();
  const api = createApi({
    fetcher: (_, options) => Promise.reject(options.signal.reason),
  });
  controller.abort();
  await assert.rejects(api.projects({}, controller.signal), { name: 'AbortError' });
});
