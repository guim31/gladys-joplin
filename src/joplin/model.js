// -----------------------------------------------------------------------------
// Joplin answers -> what Gladys shows: the followed notebooks (with their
// sub-notebooks), the to-dos of each, the next due date; and what users type
// in scenes (a notebook, a due date) -> what the API wants.
// -----------------------------------------------------------------------------

const clean = (value) => (typeof value === 'string' ? value.trim() : '');
const lower = (value) => clean(value).toLocaleLowerCase();

/** A note as the integration keeps it (never its body). */
export function toNote(raw) {
  return {
    id: String(raw.id),
    parentId: clean(raw.parent_id),
    title: clean(raw.title),
    isTodo: Number(raw.is_todo) === 1,
    due: Number(raw.todo_due) > 0 ? Number(raw.todo_due) : 0,
    done: Number(raw.todo_completed) > 0,
    updated: Number(raw.user_updated_time) || 0,
  };
}

export const isOpen = (note) => note.isTodo && !note.done;

/** Folders by id, and the children of each. */
export function folderTree(folders) {
  const byId = new Map();
  const children = new Map();
  for (const raw of folders) {
    const folder = { id: String(raw.id), parentId: clean(raw.parent_id), title: clean(raw.title) };
    byId.set(folder.id, folder);
  }
  for (const folder of byId.values()) {
    if (!children.has(folder.parentId)) {
      children.set(folder.parentId, []);
    }
    children.get(folder.parentId).push(folder);
  }
  return { byId, children };
}

/** `Maison/Courses`: the path of a folder, from the top. */
export function folderPath(tree, id) {
  const parts = [];
  const seen = new Set();
  let folder = tree.byId.get(id);
  while (folder && !seen.has(folder.id)) {
    seen.add(folder.id);
    parts.unshift(folder.title);
    folder = tree.byId.get(folder.parentId);
  }
  return parts.join('/');
}

/** A folder and every sub-folder below it. */
export function descendants(tree, id) {
  const ids = new Set();
  const stack = [id];
  while (stack.length > 0) {
    const current = stack.pop();
    if (ids.has(current)) {
      continue;
    }
    ids.add(current);
    for (const child of tree.children.get(current) ?? []) {
      stack.push(child.id);
    }
  }
  return ids;
}

/**
 * A notebook typed by a user: its full path (`Maison/Courses`), or its title
 * when no path matches (the one with the shortest path when several share it),
 * case-insensitive. Null when none.
 */
export function findFolder(tree, wanted) {
  const name = lower(wanted).replace(/\s*\/\s*/g, '/');
  if (!name) {
    return null;
  }
  const folders = [...tree.byId.values()];
  const byPath = folders.find((f) => lower(folderPath(tree, f.id)) === name);
  if (byPath) {
    return byPath;
  }
  const byTitle = folders
    .filter((f) => lower(f.title) === name)
    .sort((a, b) => folderPath(tree, a.id).length - folderPath(tree, b.id).length);
  return byTitle[0] ?? null;
}

/**
 * The followed notebooks: those named in the configuration (the missing ones
 * listed apart), or every top-level notebook when none is named.
 * @param {ReturnType<typeof folderTree>} tree
 * @param {string[]} names
 */
export function followedFolders(tree, names) {
  if (names.length === 0) {
    const top = (tree.children.get('') ?? []).slice();
    top.sort((a, b) => a.title.localeCompare(b.title));
    return { folders: top.slice(0, 20), missing: [] };
  }
  const folders = [];
  const missing = [];
  for (const name of names) {
    const folder = findFolder(tree, name);
    if (!folder) {
      missing.push(name);
    } else if (!folders.includes(folder)) {
      folders.push(folder);
    }
  }
  return { folders, missing };
}

/** Open to-dos in an order to act on: overdue and due first, then the others. */
export function byUrgency(a, b) {
  if (a.due && b.due) {
    return a.due - b.due;
  }
  if (a.due || b.due) {
    return a.due ? -1 : 1;
  }
  return b.updated - a.updated;
}

/**
 * The figures of a set of notes.
 * @param {object[]} notes
 * @param {number} now
 */
export function summarize(notes, now) {
  const open = notes.filter(isOpen).sort(byUrgency);
  const overdue = open.filter((n) => n.due > 0 && n.due <= now);
  const next = open.find((n) => n.due > now) ?? null;
  return { open, overdue: overdue.length, next };
}

const LOCALES = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };

/** `2 Dec, 18:00`: a short local date (the TZ of Gladys, set by its supervisor). */
export function shortDate(time, language, withWeekday = false) {
  return new Intl.DateTimeFormat(LOCALES[language] ?? 'en-GB', {
    ...(withWeekday ? { weekday: 'short' } : {}),
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(time));
}

const two = (n) => String(n).padStart(2, '0');

/** `2026-12-02 18:00`, the local time, for scene variables. */
export function localStamp(time) {
  const d = new Date(time);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/**
 * A due date typed in a scene, in the local time of Gladys:
 * `2026-12-24 18:00`, `2026-12-24T18:00`, `24/12/2026 18:00`, `2026-12-24`
 * (9:00), or `18:00` (today, or tomorrow once past). 0 when empty, null when
 * not understood.
 * @param {unknown} raw
 * @param {number} now
 */
export function parseDue(raw, now) {
  const text = clean(typeof raw === 'number' ? String(raw) : raw);
  if (text === '') {
    return 0;
  }
  let match;
  let year;
  let month;
  let day;
  let hours = 9;
  let minutes = 0;
  if ((match = text.match(/^(\d{1,2})[:hH](\d{2})?$/))) {
    const base = new Date(now);
    const at = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      Number(match[1]),
      Number(match[2] ?? 0),
    );
    if (Number(match[1]) > 23 || Number(match[2] ?? 0) > 59) {
      return null;
    }
    if (at.getTime() <= now) {
      at.setDate(at.getDate() + 1);
    }
    return at.getTime();
  }
  if ((match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2})[:hH](\d{2}))?$/))) {
    [, year, month, day] = match.map(Number);
    if (match[4] !== undefined) {
      hours = Number(match[4]);
      minutes = Number(match[5]);
    }
  } else if (
    (match = text.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:[ T,]+(\d{1,2})[:hH](\d{2}))?$/))
  ) {
    [, day, month, year] = match.map(Number);
    if (match[4] !== undefined) {
      hours = Number(match[4]);
      minutes = Number(match[5]);
    }
  } else {
    return null;
  }
  if (hours > 23 || minutes > 59) {
    return null;
  }
  const at = new Date(year, month - 1, day, hours, minutes);
  // 31/02 rolls over to March: refused.
  if (at.getMonth() !== month - 1 || at.getDate() !== day) {
    return null;
  }
  return at.getTime();
}
