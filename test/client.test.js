// The Joplin client and the model, on answers recorded from a real Joplin CLI
// 3.7.1 (test/fixtures/joplin/3.7.1/), and the configuration.
process.env.TZ = 'Europe/Paris';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, normalizeUrl, parseNotebookList } from '../src/config.js';
import { JoplinClient, JoplinError, errorDetail } from '../src/joplin/client.js';
import {
  findFolder,
  folderTree,
  followedFolders,
  parseDue,
  summarize,
  toNote,
} from '../src/joplin/model.js';
import { COURSES, HOST, MAISON, NOW, TOKEN, createJoplin, fixture } from './helpers/fakeJoplin.js';

const client = (server, token = TOKEN) =>
  new JoplinClient({ url: HOST, token, fetch: server.fetch, timeout: 200 });

test('addresses: default port, scheme, pasted routes, credentials refused', () => {
  assert.equal(normalizeUrl('192.0.2.5'), 'http://192.0.2.5:41184');
  assert.equal(normalizeUrl(' 192.0.2.5:41185/ping '), 'http://192.0.2.5:41185');
  assert.equal(normalizeUrl('https://j.example.org/api/'), 'https://j.example.org/api');
  assert.equal(normalizeUrl('http://j.example.org/notes?token=x'), 'http://j.example.org');
  assert.equal(normalizeUrl('http://u:p@192.0.2.5'), null);
  assert.equal(normalizeUrl('ftp://192.0.2.5'), null);
  assert.equal(normalizeUrl(''), null);
  const config = normalizeConfig({ url: 'x y', token: ' ?token=abc ', refresh_minutes: '7' });
  assert.equal(config.urlInvalid, true);
  assert.equal(config.token, 'abc');
  assert.equal(config.refreshMinutes, 15);
  assert.equal(config.language, 'fr');
  assert.deepEqual(parseNotebookList('Maison, maison;Travail/Projets\n'), [
    'Maison',
    'Travail/Projets',
  ]);
});

test('the error of Joplin is cut before its stack trace', () => {
  assert.equal(errorDetail(fixture('forbidden')), 'Invalid "token" parameter');
  assert.equal(errorDetail(fixture('not-found')), 'Not Found');
  assert.equal(errorDetail(null), '');
});

test('the lists are read page by page; the token travels as a parameter', async () => {
  const server = createJoplin();
  for (let i = 0; i < 120; i += 1) {
    server.addNote({ title: `N${i}` });
  }
  const notes = await client(server).notes();
  assert.equal(notes.length, 125);
  assert.deepEqual(Object.keys(notes[0]).sort(), [
    'id',
    'is_todo',
    'parent_id',
    'title',
    'todo_completed',
    'todo_due',
    'user_updated_time',
  ]);
  assert.deepEqual(
    server.state.requests
      .filter((r) => r.startsWith('GET /notes'))
      .map((r) => r.match(/page=\d/)[0]),
    ['page=1', 'page=2'],
  );
  assert.equal((await client(server).folders()).length, 2);
});

test('errors: 403 bad token, 404, unreachable, not Joplin — never the token', async () => {
  const server = createJoplin();
  const kinds = async (fn) => {
    try {
      await fn();
    } catch (err) {
      assert.ok(err instanceof JoplinError);
      assert.ok(!err.message.includes(TOKEN));
      return [err.kind, err.message];
    }
    return null;
  };
  assert.deepEqual(await kinds(() => client(server, 'bad').folders()), [
    'unauthorized',
    'Joplin answered 403: Invalid "token" parameter',
  ]);
  assert.deepEqual(await kinds(() => client(server).note('nope')), [
    'not_found',
    'Joplin answered 404: Not Found',
  ]);
  server.state.html = true;
  assert.equal((await kinds(() => client(server).ping()))[0], 'invalid');
  assert.equal((await kinds(() => client(server).folders()))[0], 'invalid');
  server.state.html = false;
  server.goDown();
  assert.deepEqual(await kinds(() => client(server).ping()), [
    'unreachable',
    'Joplin unreachable (ECONNREFUSED)',
  ]);
  const slow = new JoplinClient({
    url: HOST,
    token: TOKEN,
    // What fetch throws when AbortSignal.timeout fires.
    fetch: () =>
      new Promise((resolve, reject) =>
        setTimeout(() => reject(new DOMException('timed out', 'TimeoutError')), 10),
      ),
  });
  assert.equal((await kinds(() => slow.ping()))[0], 'timeout');
});

test('notebooks: path, title, top level by default, sub-notebooks counted', () => {
  const tree = folderTree(fixture('folders').items);
  assert.equal(findFolder(tree, 'MAISON / courses').id, COURSES);
  assert.equal(findFolder(tree, 'Courses').id, COURSES);
  assert.equal(findFolder(tree, 'Nope'), null);
  assert.deepEqual(
    followedFolders(tree, []).folders.map((f) => f.id),
    [MAISON],
  );
  assert.deepEqual(followedFolders(tree, ['Courses', 'X']).missing, ['X']);
});

test('the figures of the recorded to-dos', () => {
  const notes = [...fixture('notes-page1').items, ...fixture('notes-page2').items].map(toNote);
  const summary = summarize(notes, NOW);
  assert.deepEqual(
    summary.open.map((n) => n.title),
    ['Acheter du pain', 'Réparer le portail'],
  );
  assert.equal(summary.overdue, 1);
  assert.equal(summary.next.title, 'Réparer le portail');
  assert.equal(toNote(fixture('note')).done, true);
});

test('due dates typed in scenes, in the local time of Gladys', () => {
  const at = (text) => new Date(parseDue(text, NOW)).toISOString();
  assert.equal(at('2026-12-24 18:00'), '2026-12-24T17:00:00.000Z');
  assert.equal(at('2026-12-24T18:00'), '2026-12-24T17:00:00.000Z');
  assert.equal(at('24/12/2026 18h30'), '2026-12-24T17:30:00.000Z');
  assert.equal(at('2026-12-24'), '2026-12-24T08:00:00.000Z');
  // NOW is 10:00 in Paris: 18:00 is today, 08:00 tomorrow.
  assert.equal(at('18:00'), '2026-12-01T17:00:00.000Z');
  assert.equal(at('8h'), '2026-12-02T07:00:00.000Z');
  assert.equal(parseDue('', NOW), 0);
  assert.equal(parseDue(undefined, NOW), 0);
  for (const bad of ['tomorrow', '2026-02-30', '25:00', '2026-12-24 18:75']) {
    assert.equal(parseDue(bad, NOW), null, bad);
  }
});
