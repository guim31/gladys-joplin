// What reaches `docker logs` at the default level (info): the lifecycle only.
// A normal cycle (reads, published states, events, polls) writes nothing at
// info, an outage logs one line, and its recovery one more.
//
// The SDK logger writes through console.log (debug, info) and console.error
// (warn, error), re-reading LOG_LEVEL on every call: the tests capture both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOST, NOW, TOKEN, createJoplin } from './helpers/fakeJoplin.js';
import { createAll, createWorld } from './helpers/world.js';

function captureLogs(t) {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = 'debug';
  const captured = [];
  const record = (...args) => captured.push(args.map(String).join(' '));
  t.mock.method(console, 'log', record);
  t.mock.method(console, 'error', record);
  t.after(() => {
    if (previous === undefined) {
      delete process.env.LOG_LEVEL;
    } else {
      process.env.LOG_LEVEL = previous;
    }
  });
  return {
    all: () => [...captured],
    lines: () => captured.filter((line) => !line.includes('[DEBUG]') && line.includes('[joplin-')),
    reset: () => captured.splice(0),
  };
}

test('a normal cycle writes nothing at info: reads, states, events, polls', async (t) => {
  const logs = captureLogs(t);
  const world = await createWorld();
  t.after(() => world.app.stop());
  await createAll(world.fake);
  const start = logs.lines();
  assert.deepEqual(start.length, 1, start.join('\n'));
  assert.match(start[0], /Connected to Joplin \(5 notes, 1 notebooks followed\)/);
  logs.reset();
  for (let i = 0; i < 5; i += 1) {
    world.server.addNote({ title: `Note ${i}`, due: NOW + (i + 1) * 60_000 });
    await world.hub.refresh();
  }
  world.clock.now = NOW + 10 * 60_000;
  await world.hub.checkDues();
  await world.fake.poll(world.fake.discoveredDevices[0]);
  await world.fake.widgetGet('tasks', { settings: {} });
  assert.equal(world.fake.sceneEvents.length, 5, 'reminders were fired');
  assert.deepEqual(logs.lines(), [], 'nothing at info or above');
});

test('one line per note written by a scene, without its content', async (t) => {
  const logs = captureLogs(t);
  const world = await createWorld();
  t.after(() => world.app.stop());
  logs.reset();
  await world.fake.sceneAction('create_note', { title: 'secret-title', body: 'secret-plans' });
  await world.fake.sceneAction('create_note', { title: 'secret-todo', todo: true });
  await world.fake.sceneAction('complete_todo', { title: 'secret-todo' });
  const lines = logs.lines();
  assert.equal(lines.length, 3, lines.join('\n'));
  assert.match(lines[0], /\[INFO\].*Note created/);
  assert.match(lines[1], /\[INFO\].*To-do created/);
  assert.match(lines[2], /\[INFO\].*To-do checked/);
  assert.ok(!logs.all().join('\n').includes('secret-'), 'the texts are not logged');
});

test('Joplin down: one warning, nothing per attempt, one line when it is back', async (t) => {
  const logs = captureLogs(t);
  const world = await createWorld();
  t.after(() => world.app.stop());
  logs.reset();
  world.server.goDown();
  for (let i = 0; i < 4; i += 1) {
    await world.hub.refresh();
  }
  const down = logs.lines();
  assert.equal(down.length, 1, down.join('\n'));
  assert.match(down[0], /\[WARN\].*Joplin unreachable \(ECONNREFUSED\)/);
  logs.reset();
  world.server.goUp();
  await world.hub.refresh();
  const back = logs.lines();
  assert.equal(back.length, 1, back.join('\n'));
  assert.match(back[0], /\[INFO\].*Joplin answers again \(5 notes\)/);
});

test('the token never reaches the logs', async (t) => {
  const logs = captureLogs(t);
  for (const secret of ['s3cr3t-wrong', TOKEN]) {
    const world = await createWorld({
      server: createJoplin(),
      config: { url: HOST, token: secret },
    });
    await world.hub.refresh();
    await world.fake.sceneAction('create_note', { title: 'X' });
    await world.app.stop();
  }
  const all = logs.all().join('\n');
  for (const secret of ['s3cr3t-wrong', TOKEN]) {
    assert.ok(!all.includes(secret), secret);
  }
});
