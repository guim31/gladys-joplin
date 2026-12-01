// -----------------------------------------------------------------------------
// A fake Joplin Data API behind a `fetch` function: it starts from the bodies
// recorded on a real Joplin CLI 3.7.1 (test/fixtures/joplin/3.7.1/), keeps its
// notebooks and notes in memory, pages its lists like Joplin (100 at most,
// `has_more`), and answers its errors (403 bad token, 404, 500 past 100).
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';

export const HOST = 'http://192.0.2.50:41185';
export const TOKEN = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
// The fixtures were recorded on 2026-12-01 around 08:45 UTC.
export const NOW = Date.parse('2026-12-01T09:00:00.000Z');

export const MAISON = '0871ef1851b84d47998562a420de99c4';
export const COURSES = 'a0d94227e8004710b4d1e77a292615bf';
export const PAIN = '74be57de37e34e09900f9ebc961c6f11'; // overdue to-do
export const PORTAIL = '96fe4e262da848428003f4b1896d796b'; // to-do due in 2100

const DIR = new URL('../fixtures/joplin/3.7.1/', import.meta.url);
export const fixture = (name) => JSON.parse(readFileSync(new URL(`${name}.json`, DIR), 'utf8'));
export const PING = readFileSync(new URL('ping.txt', DIR), 'utf8');

export const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const FULL_NOTE = fixture('create-todo');

export function createJoplin() {
  const state = {
    folders: structuredClone(fixture('folders').items),
    notes: structuredClone([...fixture('notes-page1').items, ...fixture('notes-page2').items]),
    down: false,
    html: false,
    requests: [],
    clock: Date.parse('2026-12-01T08:50:00.000Z'),
    serial: 0,
  };
  const answer = (status, body, type = 'application/json') =>
    new Response(type === 'application/json' ? JSON.stringify(body) : body, {
      status,
      headers: { 'content-type': type },
    });
  const tick = () => {
    state.clock += 1_000;
    return state.clock;
  };
  const newId = () => `fa${String((state.serial += 1)).padStart(30, '0')}`;
  const byId = (id) => state.notes.find((n) => n.id === id);

  /** A note created in Joplin (by a user or the API). */
  function addNote({ title = 'New note', parent = MAISON, todo = false, due = 0, done = 0 } = {}) {
    const note = {
      id: newId(),
      parent_id: parent,
      title,
      is_todo: todo || due ? 1 : 0,
      todo_due: due,
      todo_completed: done,
      user_updated_time: tick(),
    };
    state.notes.push(note);
    return note;
  }

  function addFolder({ title, parent = '' }) {
    const folder = { id: newId(), parent_id: parent, title };
    state.folders.push(folder);
    return folder;
  }

  const pick = (item, fields) =>
    fields ? Object.fromEntries(fields.split(',').map((f) => [f, item[f]])) : item;

  function page(items, params) {
    const limit = Number(params.get('limit') ?? 100);
    if (limit > 100) {
      return answer(500, {
        error: `Internal Server Error: Limit out of bond: ${limit}: \n\nError`,
      });
    }
    const index = Number(params.get('page') ?? 1);
    const slice = items.slice((index - 1) * limit, index * limit);
    return answer(200, {
      items: slice.map((i) => pick(i, params.get('fields'))),
      has_more: index * limit < items.length,
    });
  }

  async function fetch(url, init = {}) {
    const { pathname, searchParams } = new URL(url);
    const method = init.method ?? 'GET';
    const shown = new URLSearchParams(searchParams);
    shown.delete('token');
    state.requests.push(`${method} ${pathname}${shown.size ? `?${shown}` : ''}`);
    if (state.down) {
      throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    }
    if (state.html) {
      return answer(200, '<html>Hello</html>', 'text/html');
    }
    if (pathname === '/ping') {
      return answer(200, PING, 'text/plain');
    }
    if (searchParams.get('token') !== TOKEN) {
      return answer(403, fixture('forbidden'));
    }
    if (method === 'GET' && pathname === '/folders') {
      return page(state.folders, searchParams);
    }
    if (method === 'GET' && pathname === '/notes') {
      return page(state.notes, searchParams);
    }
    const match = pathname.match(/^\/notes\/([^/]+)$/);
    if (match) {
      if (state.failNote === decodeURIComponent(match[1])) {
        return answer(500, { error: 'Internal Server Error: SQLITE_BUSY: \n\nError' });
      }
      const note = byId(decodeURIComponent(match[1]));
      if (!note) {
        return answer(404, fixture('not-found'));
      }
      if (method === 'GET') {
        return answer(200, pick(note, searchParams.get('fields')));
      }
      if (method === 'PUT') {
        Object.assign(note, JSON.parse(init.body), { user_updated_time: tick() });
        return answer(200, { ...FULL_NOTE, ...note });
      }
    }
    if (method === 'POST' && pathname === '/notes') {
      const body = JSON.parse(init.body);
      const note = addNote({
        title: body.title,
        // Joplin puts a note without notebook in the one selected last.
        parent: body.parent_id ?? COURSES,
        todo: body.is_todo === 1,
        due: body.todo_due ?? 0,
      });
      state.lastBody = body;
      return answer(200, { ...FULL_NOTE, ...note, body: body.body ?? '' });
    }
    return answer(404, fixture('not-found'));
  }

  return {
    state,
    fetch,
    addNote,
    addFolder,
    note: byId,
    goDown() {
      state.down = true;
    },
    goUp() {
      state.down = false;
    },
  };
}
