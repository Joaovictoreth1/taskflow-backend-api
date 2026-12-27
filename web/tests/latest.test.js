import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLatest } from '../public/workspace/latest.js';

test('only the newest request may update its results', () => {
  const jobs = createLatest();
  const older = jobs.begin();
  assert.equal(older.current(), true);
  const newer = jobs.begin();
  assert.equal(older.current(), false);
  assert.equal(older.signal.aborted, true);
  assert.equal(newer.current(), true);
  assert.equal(newer.signal.aborted, false);
});

test('repeated cancellation does not poison the next request', () => {
  const jobs = createLatest();
  jobs.cancel();
  const previous = jobs.begin();
  jobs.cancel();
  jobs.cancel();
  const next = jobs.begin();
  assert.equal(previous.current(), false);
  assert.equal(next.current(), true);
  assert.equal(next.signal.aborted, false);
});

test('aborting a request synchronously prevents it from publishing results', () => {
  const jobs = createLatest();
  const pending = jobs.begin();
  const observed = [];
  pending.signal.addEventListener('abort', () => observed.push(pending.current()));
  jobs.begin();
  assert.deepEqual(observed, [false]);
});

test('canceling a provider transition invalidates outstanding requests', () => {
  const jobs = createLatest();
  const waiting = jobs.begin();
  jobs.cancel();
  assert.equal(waiting.current(), false);
  assert.equal(waiting.signal.aborted, true);
  assert.equal(jobs.begin().current(), true);
});
