// -----------------------------------------------------------------------------
// The hub against the SDK's fake Gladys and a fake Joplin built from real
// answers: devices and states, the timer, the reminders, the scene actions,
// the widget and the connection status.
// -----------------------------------------------------------------------------

process.env.TZ = 'Europe/Paris';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { MemoryStore } from '../src/store.js';
import {
  COURSES,
  HOST,
  MAISON,
  NOW,
  PAIN,
  PORTAIL,
  TOKEN,
  createJoplin,
  settle,
} from './helpers/fakeJoplin.js';
import {
  CONFIG,
  createAll,
  createWorld,
  mainDevice,
  mainFeature,
  notebookDevice,
  notebookFeature,
} from './helpers/world.js';

const dueEvents = (fake) => fake.sceneEvents.filter((e) => e.key === 'todo_due');

test('a Joplin device and one per top-level notebook, their states once added', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const devices = world.fake.discoveredDevices;
  assert.deepEqual(
    devices.map((d) => [d.name, d.external_id]),
    [
      ['Joplin', mainDevice],
      ['Maison', notebookDevice(MAISON)],
    ],
  );
  assert.equal(world.fake.states.length, 0, 'no state before the devices are added');
  // A to-do in the sub-notebook "Courses" counts for "Maison".
  world.server.addNote({ title: 'Lait', parent: COURSES, todo: true });
  await world.hub.refresh();
  await createAll(world.fake);
  assert.equal(world.fake.lastState(mainFeature('notes')), 6);
  assert.equal(world.fake.lastState(mainFeature('latest')), 'Lait');
  assert.equal(world.fake.lastState(notebookFeature(MAISON, 'open')), 3);
  assert.equal(world.fake.lastState(notebookFeature(MAISON, 'overdue')), 1, 'Acheter du pain');
  assert.equal(
    world.fake.lastState(notebookFeature(MAISON, 'next')),
    '1 janv., 01:00 · Réparer le portail',
  );
  assert.equal(devices[1].params[0].value, 'Maison');
  assert.equal(devices[0].params[0].value, HOST);
});

test('followed notebooks by title or path; a missing one is said in the test', async (t) => {
  const world = await createWorld({
    config: { ...CONFIG, notebooks: 'maison/courses; Nowhere', language: 'en' },
  });
  t.after(() => world.app.stop());
  assert.deepEqual(
    world.fake.discoveredDevices.map((d) => d.name),
    ['Joplin', 'Courses'],
  );
  const ack = await world.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.equal(
    ack.data.message.fr,
    'Connecté à Joplin : 5 note(s), 2 carnet(s). Carnets introuvables : Nowhere',
  );
});

test('every page of a large Joplin is read, 100 notes at a time', async (t) => {
  const server = createJoplin();
  for (let i = 0; i < 230; i += 1) {
    server.addNote({ title: `N${i}` });
  }
  const world = await createWorld({ server });
  t.after(() => world.app.stop());
  await createAll(world.fake);
  assert.equal(world.fake.lastState(mainFeature('notes')), 235);
  const pages = server.state.requests.filter((r) => r.startsWith('GET /notes?'));
  assert.equal(pages.length, 3);
  assert.ok(pages.every((r) => r.includes('limit=100')));
  assert.ok(!pages.some((r) => r.includes('body')), 'the bodies are never read');
});

test('the container reads Joplin on its own timer, without onPoll', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const world = await createWorld({ config: { ...CONFIG, refresh_minutes: '5' } });
  t.after(() => world.app.stop());
  await createAll(world.fake);
  world.server.addNote({ title: 'Read me', todo: true });
  t.mock.timers.tick(5 * 60_000);
  await settle(20);
  assert.equal(world.fake.lastState(mainFeature('notes')), 6);
  assert.equal(world.fake.lastState(notebookFeature(MAISON, 'open')), 3);
});

test('reminders: past due dates are a silent baseline, the next one fires once', async (t) => {
  const store = new MemoryStore();
  const world = await createWorld({ store });
  t.after(() => world.app.stop());
  assert.equal(dueEvents(world.fake).length, 0, 'the overdue bread is not announced');
  assert.equal(store.data.dueMark, NOW);
  const soon = world.server.addNote({ title: 'Four', parent: COURSES, due: NOW + 10 * 60_000 });
  const done = world.server.addNote({ title: 'Fait', due: NOW + 5 * 60_000, done: NOW });
  const moved = world.server.addNote({ title: 'Moved', due: NOW + 6 * 60_000 });
  await world.hub.refresh();
  moved.todo_due = NOW + 3_600_000; // changed in Joplin after the read
  world.clock.now = NOW + 11 * 60_000;
  await world.hub.checkDues();
  assert.deepEqual(dueEvents(world.fake), [
    {
      key: 'todo_due',
      data: {
        notebook: notebookDevice(MAISON),
        task_title: 'Four',
        notebook_name: 'Courses',
        due: '2026-12-01 10:10',
        note_id: soon.id,
      },
    },
  ]);
  assert.ok(done && moved);
  await world.hub.checkDues();
  await world.hub.refresh();
  assert.equal(dueEvents(world.fake).length, 1, 'never twice');

  // A restart keeps the mark: nothing announced again.
  const again = await createWorld({ server: world.server, store, clock: world.clock });
  t.after(() => again.app.stop());
  assert.equal(dueEvents(again.fake).length, 0);
});

test('a reminder waits while Joplin is down, and is dropped once too late', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  world.server.addNote({ title: 'Late', due: NOW + 60_000 });
  await world.hub.refresh();
  world.server.goDown();
  world.clock.now = NOW + 2 * 60_000;
  await world.hub.checkDues();
  assert.equal(dueEvents(world.fake).length, 0);
  world.server.goUp();
  await world.hub.checkDues();
  assert.equal(dueEvents(world.fake).length, 1, 'fired once Joplin answers');

  world.server.addNote({ title: 'Too late', due: world.clock.now + 60_000 });
  await world.hub.refresh();
  world.server.goDown();
  world.clock.now += 7 * 3_600_000;
  await world.hub.checkDues();
  world.server.goUp();
  await world.hub.checkDues();
  assert.equal(dueEvents(world.fake).length, 1, 'seven hours late: dropped');
});

test('the reminder timer fires at the due time, and the counters follow', async (t) => {
  const clock = {
    get now() {
      return Date.now();
    },
  };
  const world = await createWorld({ clock, timings: { widgetGap: 0, dueDelay: 0 } });
  t.after(() => world.app.stop());
  await createAll(world.fake);
  world.server.addNote({ title: 'Now', due: Date.now() + 1_000 });
  await world.hub.refresh();
  assert.equal(world.fake.lastState(notebookFeature(MAISON, 'overdue')), 1);
  assert.equal(dueEvents(world.fake).length, 0);
  // A loaded machine may be late: wait for the timer, five seconds at most.
  for (let i = 0; i < 50 && dueEvents(world.fake).length === 0; i += 1) {
    await settle(100);
  }
  await settle(50);
  assert.equal(dueEvents(world.fake).length, 1);
  assert.equal(world.fake.lastState(notebookFeature(MAISON, 'overdue')), 2);
});

test('create_note: a note, a to-do with a due date, in a notebook by path', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  let ack = await world.fake.sceneAction('create_note', { title: 'Idée', body: '# Hello' });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  assert.equal(world.server.state.lastBody.is_todo, undefined);
  assert.equal(world.server.state.lastBody.body, '# Hello');
  assert.equal(ack.data.outputs.notebook_name, 'Courses', "Joplin's choice");

  ack = await world.fake.sceneAction('create_note', {
    title: 'Poubelles',
    notebook: 'Maison / Courses',
    due: '2026-12-02 19:30',
  });
  assert.equal(ack.success, true);
  assert.deepEqual(world.server.state.lastBody, {
    title: 'Poubelles',
    body: '',
    parent_id: COURSES,
    is_todo: 1,
    todo_due: Date.parse('2026-12-02T18:30:00Z'),
  });
  assert.equal(ack.data.outputs.notebook_name, 'Courses');

  await world.fake.sceneAction('create_note', { title: 'Four', due_in_minutes: 30 });
  assert.equal(world.server.state.lastBody.todo_due, NOW + 30 * 60_000);
  await world.fake.sceneAction('create_note', { title: 'T', todo: true });
  assert.equal(world.server.state.lastBody.is_todo, 1);
  assert.equal(world.server.state.lastBody.todo_due, undefined);
});

test('create_note fails in red: notebook, due date, title, Joplin down, bad token', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const cases = [
    [{ title: 'X', notebook: 'Nowhere' }, 'Aucun carnet « Nowhere » dans Joplin.'],
    [{ title: 'X', due: 'demain' }, /Échéance non comprise : « demain »/],
    [{ title: 'X', due: '2026-02-31' }, /Échéance non comprise/],
    [{ title: '  ' }, 'Saisissez un titre.'],
  ];
  for (const [fields, expected] of cases) {
    const ack = await world.fake.sceneAction('create_note', fields);
    assert.equal(ack.success, false, JSON.stringify(fields));
    if (typeof expected === 'string') {
      assert.equal(ack.error.fr, expected);
    } else {
      assert.match(ack.error.fr, expected);
    }
  }
  world.server.goDown();
  const down = await world.fake.sceneAction('create_note', { title: 'X' });
  assert.equal(down.error.fr, "Joplin ne répond pas : rien n'a été fait.");

  const wrong = await createWorld({ config: { url: HOST, token: 'wrong' } });
  t.after(() => wrong.app.stop());
  const refused = await wrong.fake.sceneAction('create_note', { title: 'X' });
  assert.equal(refused.error.fr, "Joplin a refusé le jeton : rien n'a été fait.");
});

test('complete_todo: by title, in a notebook, the most urgent first', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const later = world.server.addNote({ title: 'Pain', due: NOW + 3_600_000 });
  const sooner = world.server.addNote({ title: 'pain', parent: COURSES, due: NOW + 60_000 });
  await world.hub.refresh();
  let ack = await world.fake.sceneAction('complete_todo', { title: 'PAIN' });
  assert.equal(ack.success, true);
  assert.equal(ack.data.outputs.note_id, sooner.id);
  assert.ok(world.server.note(sooner.id).todo_completed > 0);
  ack = await world.fake.sceneAction('complete_todo', { title: 'pain', notebook: 'Courses' });
  assert.equal(ack.success, false, 'the one of Courses is done already');
  assert.equal(ack.error.fr, 'Aucune tâche ouverte « pain » dans Joplin.');
  ack = await world.fake.sceneAction('complete_todo', { title: 'Pain', notebook: 'Maison' });
  assert.equal(ack.data.outputs.note_id, later.id);
  // A to-do created since the last read is found by a fresh read.
  const fresh = world.server.addNote({ title: 'Nouvelle', todo: true });
  ack = await world.fake.sceneAction('complete_todo', { title: 'Nouvelle' });
  assert.equal(ack.data.outputs.note_id, fresh.id);
});

test('the widget: tiles, urgent to-dos, buttons that check them', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const ack = await world.fake.widgetGet('tasks', { settings: {}, language: 'fr' });
  assert.equal(ack.success, true);
  const content = ack.data.content;
  validateWidgetContent(content);
  assert.deepEqual(
    content.components.map((c) => c.type),
    ['value', 'value', 'status', 'button', 'button'],
  );
  assert.deepEqual(
    content.components[2].items.map((i) => [i.label, i.color]),
    [
      ['Acheter du pain', 'danger'],
      ['Réparer le portail', 'neutral'],
    ],
  );
  const button = content.components[3].action;
  assert.deepEqual(button, { key: 'done_1', params: { id: PAIN, due: 1700000000000 } });

  // A tap: done, green; again: changed meanwhile, red.
  let tap = await world.fake.widgetAction('tasks', button.key, button.params);
  assert.equal(tap.success, true, JSON.stringify(tap.error));
  assert.ok(world.server.note(PAIN).todo_completed > 0);
  tap = await world.fake.widgetAction('tasks', button.key, button.params);
  assert.equal(tap.success, false);
  assert.match(tap.error.fr, /a changé dans Joplin/);

  const hidden = await world.fake.widgetGet('tasks', {
    settings: { hide_counters: true, hide_buttons: true, device: notebookDevice(MAISON) },
    language: 'en',
  });
  assert.deepEqual(
    hidden.data.content.components.map((c) => c.type),
    ['status'],
  );
  assert.equal(hidden.data.content.components[0].items[0].label, 'Réparer le portail');
  const unknown = await world.fake.widgetGet('tasks', {
    settings: { device: notebookDevice('gone') },
    language: 'en',
  });
  assert.match(unknown.data.content.components[0].text, /no longer followed/);
});

test('the widget is told to refresh when a device is added', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const before = world.fake.widgetRefreshes.length;
  await createAll(world.fake);
  assert.ok(world.fake.widgetRefreshes.length > before);
});

test('connection status: missing settings, bad token, not Joplin, down then back', async (t) => {
  const empty = await createWorld({ config: {} });
  t.after(() => empty.app.stop());
  assert.equal(empty.fake.connectionStatus.connected, false);
  assert.match(empty.fake.connectionStatus.message.fr, /Saisissez l'adresse de Joplin/);
  const test1 = await empty.fake.action('test_connection', {});
  assert.equal(test1.success, false, 'red');

  const wrong = await createWorld({ config: { url: HOST, token: 'nope' } });
  t.after(() => wrong.app.stop());
  assert.match(wrong.fake.connectionStatus.message.en, /Joplin refused the token/);

  const server = createJoplin();
  server.state.html = true;
  const other = await createWorld({ server });
  t.after(() => other.app.stop());
  assert.match(other.fake.connectionStatus.message.en, /does not answer like Joplin/);

  const world = await createWorld();
  t.after(() => world.app.stop());
  assert.equal(world.fake.connectionStatus.connected, true);
  world.server.goDown();
  await world.hub.refresh();
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.match(world.fake.connectionStatus.message.de, /Joplin antwortet nicht/);
  world.server.goUp();
  await world.hub.refresh();
  assert.equal(world.fake.connectionStatus.connected, true);
  assert.equal(
    world.server.state.requests.filter((r) => r.includes(TOKEN)).length,
    0,
    'the fake strips it',
  );
});

test('an address without port gets the Joplin one; the token is sent as a parameter', async (t) => {
  const seen = [];
  const server = createJoplin();
  const world = await createWorld({
    server: {
      ...server,
      fetch: (url, init) => {
        seen.push(url);
        return server.fetch(url.replace(':41184', ':41185'), init);
      },
    },
    config: { url: '192.0.2.50', token: `token=${TOKEN}` },
  });
  t.after(() => world.app.stop());
  assert.ok(seen.every((u) => u.startsWith('http://192.0.2.50:41184/')));
  assert.ok(seen.some((u) => u.includes(`token=${TOKEN}`)));
  assert.equal(world.fake.connectionStatus.connected, true);
  assert.equal(PORTAIL.length, 32);
});

test('reminders: a retry announces nothing twice, a failing to-do is given up', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const due = NOW + 60_000;
  world.server.addNote({ title: 'A', due });
  const b = world.server.addNote({ title: 'B', due });
  world.server.addNote({ title: 'C', due: due + 60_000 });
  await world.hub.refresh();
  world.clock.now = NOW + 3 * 60_000;
  world.server.state.failNote = b.id;
  await world.hub.checkDues();
  assert.deepEqual(
    dueEvents(world.fake).map((e) => e.data.task_title),
    ['A'],
  );
  world.server.state.failNote = undefined;
  await world.hub.checkDues();
  assert.deepEqual(
    dueEvents(world.fake).map((e) => e.data.task_title),
    ['A', 'B', 'C'],
    'B once Joplin answers, A not twice',
  );

  const d = world.server.addNote({ title: 'D', due: world.clock.now + 60_000 });
  world.server.addNote({ title: 'E', due: world.clock.now + 120_000 });
  await world.hub.refresh();
  world.clock.now += 3 * 60_000;
  world.server.state.failNote = d.id;
  for (let i = 0; i < 5; i += 1) {
    await world.hub.checkDues();
  }
  assert.deepEqual(
    dueEvents(world.fake)
      .slice(3)
      .map((e) => e.data.task_title),
    ['E'],
    'D given up after five tries, E not held back',
  );
});

test('a to-do of a followed sub-notebook carries the sub-notebook device', async (t) => {
  const world = await createWorld({ config: { ...CONFIG, notebooks: 'Maison, Maison/Courses' } });
  t.after(() => world.app.stop());
  world.server.addNote({ title: 'Lait', parent: COURSES, due: NOW + 60_000 });
  await world.hub.refresh();
  world.clock.now = NOW + 2 * 60_000;
  await world.hub.checkDues();
  assert.equal(dueEvents(world.fake)[0].data.notebook, notebookDevice(COURSES));
});

test('a notebook created since the last read is found by a fresh read', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  world.server.addFolder({ title: 'Garage' });
  const ack = await world.fake.sceneAction('create_note', { title: 'Pneus', notebook: 'garage' });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  assert.equal(ack.data.outputs.notebook_name, 'Garage');
  const none = await world.fake.sceneAction('complete_todo', { title: 'X', notebook: 'Cave' });
  assert.equal(none.error.fr, 'Aucun carnet « Cave » dans Joplin.');
});

test('reminders: a Joplin outage of ten minutes loses no reminder', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  world.server.addNote({ title: 'A', due: NOW + 60_000 });
  world.server.addNote({ title: 'B', due: NOW + 120_000 });
  await world.hub.refresh();
  world.server.goDown();
  for (let minute = 1; minute <= 10; minute += 1) {
    world.clock.now = NOW + minute * 60_000;
    await world.hub.checkDues();
  }
  world.server.goUp();
  await world.hub.checkDues();
  assert.deepEqual(
    dueEvents(world.fake).map((e) => e.data.task_title),
    ['A', 'B'],
  );
});
