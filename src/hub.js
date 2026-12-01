// -----------------------------------------------------------------------------
// The hub: the link to one Joplin and everything Gladys sees of it — the
// devices, their states, the connection status, the due-date reminders, and
// the notes and to-dos written from scenes and from the widget.
//
// Joplin pushes nothing: the container reads it every `refresh_minutes` (15 by
// default) on its own timer (should_poll: false). A read is two paged lists:
// the notebooks, and every note with its title and to-do fields — never its
// body. The reminders do not wait for a read: a timer wakes up at the next
// known due date, checks that to-do again, and fires `todo_due`.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import {
  buildMainDevice,
  buildMainStates,
  buildNotebookDevice,
  buildNotebookStates,
  mainIds,
  notebookIds,
  parseExternalId,
} from './devices.js';
import { JoplinClient, JoplinError } from './joplin/client.js';
import {
  descendants,
  findFolder,
  folderPath,
  folderTree,
  followedFolders,
  isOpen,
  localStamp,
  parseDue,
  summarize,
  toNote,
} from './joplin/model.js';
import { MemoryStore } from './store.js';
import {
  MISSING_TEXT,
  STATUS_TEXT,
  TEST_TEXT,
  actionMessage,
  allLanguages,
  failure,
  ActionFailure,
} from './texts.js';

const logger = createLogger({ name: 'joplin-hub' });

export const WIDGET_KEY = 'tasks';
export const TRIGGERS = { due: 'todo_due' };

export const DEFAULT_TIMINGS = {
  // requestWidgetRefresh is dropped by the core beyond one call per 10 s.
  widgetGap: 10_500,
  // An unchanged value is sent again before Gladys calls it stale (48 h).
  heartbeat: 6 * 3_600_000,
  requestTimeout: 15_000,
  // The reminder timer never sleeps longer (clock changes, suspended host).
  dueTimerMax: 3_600_000,
  // A second after the due time, so that the to-do is past it.
  dueDelay: 1_000,
  dueRetry: 60_000,
};

// A reminder that could not be fired for this long (Joplin or Gladys down) is
// dropped: "the bread is due" six hours late helps nobody.
export const MAX_LATE = 6 * 3_600_000;
// Reminders fired at once at most (a library imported with past dates).
export const MAX_DUE_EVENTS = 10;
// Checks after which a reminder that keeps failing is given up.
export const MAX_DUE_TRIES = 5;

const linkOf = (config) => JSON.stringify([config.url, config.token]);

export class Hub {
  constructor({ gladys, fetch, timings, now = Date.now, store }) {
    this.gladys = gladys;
    this.fetch = fetch;
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    this.now = now;
    this.store = store ?? new MemoryStore();
    this.config = {
      url: null,
      urlInvalid: false,
      token: '',
      notebooks: [],
      refreshMinutes: 15,
      language: 'fr',
    };
    this.client = null;
    /** the last read: { tree, notes } */
    this.data = null;
    /** the followed notebooks: [{ folder, path, ids: Set, notes }] */
    this.followed = [];
    this.missing = [];
    this.failure = null;
    this.announced = false;
    this.lastStatus = '';
    this.missingLogged = '';
    /** the time up to which the due dates were announced */
    this.dueMark = null;
    this.dueChecking = Promise.resolve();
    this.dueTimer = null;
    this.dueRetrying = false;
    /** `<id>@<due>` announced past the mark (a retry moves the mark back) */
    this.dueFired = new Set();
    /** `<id>@<due>` -> failed checks: a to-do that keeps failing is given up */
    this.dueTries = new Map();
    this.eventFailing = false;
    this.devicesFailing = false;
    this.publishFailing = false;
    this.configuring = Promise.resolve();
    this.refreshTimer = null;
    this.refreshing = null;
    this.refreshAgain = false;
    this.widgetRefreshAt = 0;
    this.widgetTimer = null;
    this.stopped = false;
  }

  get language() {
    return this.config.language;
  }

  get loaded() {
    return this.data !== null;
  }

  async start(config) {
    const saved = await this.store.load();
    this.dueMark = Number.isFinite(saved.dueMark) ? saved.dueMark : null;
    if (Array.isArray(saved.fired)) {
      this.dueFired = new Set(saved.fired.filter((k) => typeof k === 'string').slice(-100));
    }
    await this.reconfigure(config);
  }

  /** One configuration change at a time: a second one waits for the first. */
  reconfigure(config) {
    const run = this.configuring.then(() => this.#reconfigure(config));
    this.configuring = run.catch(() => {});
    return run;
  }

  async #reconfigure(config) {
    const previous = this.config;
    this.config = config;
    const linkChanged = linkOf(previous) !== linkOf(config) || !this.client;
    if (linkChanged || previous.refreshMinutes !== config.refreshMinutes) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    if (linkChanged) {
      this.client = null;
      this.data = null;
      this.followed = [];
      this.failure = null;
      this.announced = false;
      if (config.url && config.token) {
        this.client = new JoplinClient({
          url: config.url,
          token: config.token,
          fetch: this.fetch,
          timeout: this.timings.requestTimeout,
        });
      }
    }
    if (this.client && !this.refreshTimer) {
      this.refreshTimer = setInterval(
        () => this.refresh().catch((err) => logger.error('Read failed', err)),
        config.refreshMinutes * 60_000,
      );
      this.refreshTimer.unref?.();
    }
    if (linkChanged || JSON.stringify(previous.notebooks) !== JSON.stringify(config.notebooks)) {
      await this.refresh();
    } else {
      // Language or interval only: same data, new names and texts.
      this.gladys.forgetPublishedStates?.();
      await this.#update();
    }
    await this.updateConnectionStatus();
  }

  /** Gladys reconnected (it may have restarted): send everything again. */
  async resync(config) {
    this.gladys.forgetPublishedStates?.();
    this.lastStatus = '';
    await this.reconfigure(config);
  }

  async stop() {
    this.stopped = true;
    clearInterval(this.refreshTimer);
    clearTimeout(this.dueTimer);
    clearTimeout(this.widgetTimer);
    this.refreshTimer = null;
    await this.store.flush();
  }

  // --- Reading Joplin -------------------------------------------------------

  /** Read Joplin (one read at a time; a request during it runs once after). */
  refresh() {
    if (this.refreshing) {
      this.refreshAgain = true;
      return this.refreshing;
    }
    this.refreshing = (async () => {
      do {
        this.refreshAgain = false;
        try {
          await this.#refreshOnce();
        } catch (err) {
          // Never ends the loop: a read queued meanwhile (new address) still runs.
          logger.error('Read failed', err);
        }
      } while (this.refreshAgain && !this.stopped);
    })().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  async #refreshOnce() {
    const client = this.client;
    if (this.stopped) {
      return;
    }
    if (!client) {
      await this.publishDevices();
      await this.updateConnectionStatus();
      return;
    }
    let folders;
    let notes;
    try {
      if (!this.announced) {
        // Tells "not Joplin" from "wrong token" on the first read.
        await client.ping();
      }
      [folders, notes] = await Promise.all([client.folders(), client.notes()]);
    } catch (err) {
      if (client !== this.client) {
        return;
      }
      this.#fail(err);
      await this.updateConnectionStatus();
      return;
    }
    if (client !== this.client || this.stopped) {
      return;
    }
    this.#load(folders, notes);
    this.#recover();
    await this.#update();
    await this.checkDues();
    await this.updateConnectionStatus();
  }

  #load(folders, rawNotes) {
    const tree = folderTree(folders);
    const notes = rawNotes.map(toNote);
    this.data = { tree, notes };
    const { folders: chosen, missing } = followedFolders(tree, this.config.notebooks);
    this.missing = missing;
    const key = missing.join('\n');
    if (key !== this.missingLogged) {
      if (missing.length > 0) {
        logger.warn(`Notebooks not found in Joplin: ${missing.join(', ')}`);
      }
      this.missingLogged = key;
    }
    this.followed = chosen.map((folder) => {
      const ids = descendants(tree, folder.id);
      return {
        folder,
        path: folderPath(tree, folder.id),
        ids,
        notes: notes.filter((n) => ids.has(n.parentId)),
      };
    });
  }

  /** Devices, states and widget from the last read. */
  async #update() {
    await this.publishDevices();
    await this.publishStates();
    this.refreshWidget();
    this.#scheduleDue();
  }

  #fail(err) {
    if (this.failure === null) {
      logger.warn(`Joplin: ${err.message}`);
    } else {
      logger.debug(`Joplin still failing: ${err.message}`);
    }
    this.failure = err instanceof JoplinError ? err.kind : 'unreachable';
  }

  #recover() {
    const count = this.data.notes.length;
    if (this.failure !== null) {
      logger.info(`Joplin answers again (${count} notes)`);
    } else if (!this.announced) {
      logger.info(
        `Connected to Joplin (${count} notes, ${this.followed.length} notebooks followed)`,
      );
    }
    this.announced = true;
    this.failure = null;
  }

  // --- Devices and states ---------------------------------------------------

  #isCreated(externalId) {
    return (this.gladys.devices ?? []).some((device) => device.external_id === externalId);
  }

  buildDevices() {
    if (!this.loaded) {
      return [];
    }
    return [
      buildMainDevice(this.gladys, this.language, this.config.url ?? ''),
      ...this.followed.map((f) =>
        buildNotebookDevice(this.gladys, f.folder, f.path, this.language),
      ),
    ];
  }

  async publishDevices() {
    if (this.stopped) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(this.buildDevices());
    } catch (err) {
      if (this.devicesFailing) {
        logger.debug(`Cannot publish the devices: ${err.message}`);
      } else {
        logger.warn(`Cannot publish the devices: ${err.message}`);
      }
      this.devicesFailing = true;
      return;
    }
    this.devicesFailing = false;
  }

  /** The figures of every to-do, or of one followed notebook. */
  summary(followed = null) {
    return summarize(followed ? followed.notes : this.data.notes, this.now());
  }

  #latest() {
    let latest = null;
    for (const note of this.data.notes) {
      if (!latest || note.updated > latest.updated) {
        latest = note;
      }
    }
    return latest;
  }

  /**
   * The states of the devices the user added (Gladys drops the others).
   * @param {string} [justCreated] the external id of a device just added
   */
  async publishStates(justCreated) {
    if (!this.loaded || this.stopped) {
      return;
    }
    const added = (externalId) => externalId === justCreated || this.#isCreated(externalId);
    const states = [];
    if (added(mainIds(this.gladys).device)) {
      states.push(
        ...buildMainStates(
          this.gladys,
          { notes: this.data.notes.length, latest: this.#latest() },
          this.language,
        ),
      );
    }
    for (const followed of this.followed) {
      if (added(notebookIds(this.gladys, followed.folder.id).device)) {
        states.push(
          ...buildNotebookStates(
            this.gladys,
            followed.folder.id,
            this.summary(followed),
            this.language,
          ),
        );
      }
    }
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: this.timings.heartbeat });
    } catch (err) {
      if (this.publishFailing) {
        logger.debug(`Cannot publish the states: ${err.message}`);
      } else {
        logger.warn(`Cannot publish the states: ${err.message}`);
      }
      this.publishFailing = true;
      return;
    }
    if (this.publishFailing) {
      logger.info('States published again');
    }
    this.publishFailing = false;
  }

  #ours(device) {
    return parseExternalId(this.gladys, device?.external_id);
  }

  /** The user added a device: states sent before were dropped by Gladys. */
  async onDeviceCreated(device) {
    if (!this.#ours(device)) {
      return;
    }
    this.gladys.forgetPublishedStates?.(device.external_id);
    await this.publishStates(device.external_id);
    this.refreshWidget();
  }

  /** The user renamed or deleted a device: the widget shows Gladys names. */
  onDeviceChanged(device) {
    if (this.#ours(device)) {
      this.refreshWidget();
    }
  }

  /** onPoll (the devices are not polled: the container reads on its timer). */
  async poll(device) {
    if (this.#ours(device)) {
      await this.publishStates(device.external_id);
    }
  }

  /** The followed notebook of a device; `all` for the main device or none. */
  view(externalId) {
    if (!externalId || externalId === mainIds(this.gladys).device) {
      return { followed: null, unknown: false };
    }
    const parsed = parseExternalId(this.gladys, externalId);
    const followed = this.followed.find((f) => f.folder.id === parsed?.id) ?? null;
    return { followed, unknown: !followed };
  }

  /** The name a device has in Gladys (the user may have renamed it). */
  deviceName(externalId, fallback) {
    const device = (this.gladys.devices ?? []).find((d) => d.external_id === externalId);
    return device?.name || fallback;
  }

  // --- Reminders ------------------------------------------------------------

  /** The followed notebook holding a notebook (its device), or null. */
  #followedOf(folderId) {
    // The deepest one: "Home" and "Home/Shopping" both followed, a to-do of
    // Shopping carries the Shopping device (a scene filter on it must match).
    let best = null;
    for (const followed of this.followed) {
      if (followed.ids.has(folderId) && (!best || followed.path.length > best.path.length)) {
        best = followed;
      }
    }
    return best;
  }

  /** Wake up at the next due date known (an hour at most). */
  #scheduleDue() {
    clearTimeout(this.dueTimer);
    this.dueTimer = null;
    if (this.stopped || !this.loaded) {
      return;
    }
    const now = this.now();
    // Every due date not announced yet, even one reached at this very
    // millisecond (a check that ran just before it would miss it otherwise).
    const after = this.dueMark ?? now;
    let next = Infinity;
    for (const note of this.data.notes) {
      if (isOpen(note) && note.due > after && note.due < next) {
        next = note.due;
      }
    }
    if (next === Infinity) {
      return;
    }
    // A reminder that waits for Joplin or Gladys is tried again a minute later.
    const wait =
      next > now || !this.dueRetrying
        ? Math.min(Math.max(next - now, 0) + this.timings.dueDelay, this.timings.dueTimerMax)
        : this.timings.dueRetry;
    this.dueTimer = setTimeout(() => {
      this.dueTimer = null;
      this.#onDueTimer().catch((err) => logger.error('Reminder check failed', err));
    }, wait);
    this.dueTimer.unref?.();
  }

  async #onDueTimer() {
    await this.checkDues();
    // The overdue counters and the next due date moved with the clock.
    await this.publishStates();
    this.refreshWidget();
    this.#scheduleDue();
  }

  /** Fire the to-dos whose due date passed since the last check (one check at a time). */
  checkDues() {
    const run = this.dueChecking.then(() => this.#checkDues());
    this.dueChecking = run.catch(() => {});
    return run;
  }

  async #checkDues() {
    if (!this.loaded || this.stopped || !this.client) {
      return;
    }
    const now = this.now();
    if (this.dueMark === null) {
      // First read ever: the due dates already past are not announced.
      await this.#saveMark(now);
      return;
    }
    const due = this.data.notes
      .filter((n) => isOpen(n) && n.due > this.dueMark && n.due <= now)
      .sort((a, b) => a.due - b.due);
    let mark = now;
    let fired = 0;
    this.dueRetrying = false;
    for (const note of due) {
      if (now - note.due > MAX_LATE) {
        continue;
      }
      if (fired >= MAX_DUE_EVENTS) {
        logger.info(`More than ${MAX_DUE_EVENTS} to-dos due at once: the others are skipped`);
        break;
      }
      const key = `${note.id}@${note.due}`;
      if (this.dueFired.has(key)) {
        continue; // announced before a retry moved the mark back
      }
      let outcome = await this.#fireDue(note);
      if (outcome === 'retry-note') {
        // Joplin answers, but fails on this very to-do (5xx): one that keeps
        // failing must not hold back the others for hours. An outage (Joplin
        // or Gladys down) counts nothing: MAX_LATE bounds it.
        const tries = (this.dueTries.get(key) ?? 0) + 1;
        this.dueTries.set(key, tries);
        if (tries >= MAX_DUE_TRIES) {
          logger.warn(`Reminder of ${note.id} given up after ${tries} tries`);
          outcome = 'skipped';
        } else {
          outcome = 'retry';
        }
      }
      if (outcome === 'retry') {
        this.dueRetrying = true;
        mark = note.due - 1;
        break;
      }
      this.dueTries.delete(key);
      if (outcome === 'fired') {
        fired += 1;
        this.dueFired.add(key);
      }
    }
    await this.#saveMark(Math.max(mark, this.dueMark));
  }

  async #saveMark(mark) {
    const before = this.dueFired.size;
    for (const key of this.dueFired) {
      if (Number(key.slice(key.lastIndexOf('@') + 1)) <= mark) {
        this.dueFired.delete(key);
      }
    }
    if (mark === this.dueMark && before === this.dueFired.size && this.dueFired.size === 0) {
      return;
    }
    this.dueMark = mark;
    await this.store.save({ dueMark: mark, fired: [...this.dueFired] });
  }

  /**
   * One reminder: the to-do is read again (done or moved since the last read:
   * no reminder), then announced.
   * @returns {Promise<'fired' | 'skipped' | 'retry' | 'retry-note'>}
   */
  async #fireDue(note) {
    let fresh;
    try {
      fresh = toNote(await this.client.note(note.id));
    } catch (err) {
      if (err instanceof JoplinError && err.kind === 'not_found') {
        return 'skipped'; // deleted meanwhile
      }
      // Only what may pass is tried again: Joplin down, slow, or failing (5xx).
      const outage = !(err instanceof JoplinError) || ['unreachable', 'timeout'].includes(err.kind);
      const transient =
        outage || (err.kind === 'http' && (err.status >= 500 || err.status === 429));
      logger.debug(`Reminder of ${note.id} ${transient ? 'waits' : 'skipped'}: ${err.message}`);
      return outage ? 'retry' : transient ? 'retry-note' : 'skipped';
    }
    if (!isOpen(fresh) || fresh.due !== note.due) {
      return 'skipped';
    }
    const followed = this.#followedOf(fresh.parentId);
    const folder = this.data.tree.byId.get(fresh.parentId);
    const data = {
      notebook: followed ? notebookIds(this.gladys, followed.folder.id).device : '',
      task_title: (fresh.title || '?').slice(0, 1000),
      notebook_name: (folder?.title ?? '').slice(0, 1000),
      due: localStamp(fresh.due),
      note_id: fresh.id,
    };
    logger.debug(`${TRIGGERS.due}: ${fresh.id}`);
    try {
      await this.gladys.publishSceneEvent(TRIGGERS.due, data);
    } catch (err) {
      if (this.eventFailing) {
        logger.debug(`Cannot fire ${TRIGGERS.due}: ${err.message}`);
      } else {
        logger.warn(`Cannot fire ${TRIGGERS.due}: ${err.message}`);
      }
      this.eventFailing = true;
      // A refusal for good (4xx but 429) would be refused again: dropped.
      const status = err?.status;
      const final = Number.isInteger(status) && status >= 400 && status < 500 && status !== 429;
      return final ? 'skipped' : 'retry';
    }
    if (this.eventFailing) {
      logger.info('Scene events accepted again');
    }
    this.eventFailing = false;
    return 'fired';
  }

  // --- Widget ---------------------------------------------------------------

  /** Nudge the open dashboards, with a trailing call inside the core's 10 s gap. */
  refreshWidget() {
    if (this.stopped) {
      return;
    }
    const wait = this.widgetRefreshAt + this.timings.widgetGap - this.now();
    if (wait <= 0) {
      this.widgetRefreshAt = this.now();
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
      return;
    }
    if (!this.widgetTimer) {
      this.widgetTimer = setTimeout(() => {
        this.widgetTimer = null;
        this.refreshWidget();
      }, wait);
      this.widgetTimer.unref?.();
    }
  }

  // --- Connection status ----------------------------------------------------

  statusKey() {
    if (this.config.urlInvalid) {
      return 'invalid';
    }
    if (!this.config.url) {
      return 'none';
    }
    if (!this.config.token) {
      return 'token';
    }
    if (this.failure) {
      return (
        {
          unauthorized: 'unauthorized',
          invalid: 'invalid_answer',
          redirect: 'redirect',
          not_found: 'invalid_answer',
          http: 'error',
        }[this.failure] ?? 'unreachable'
      );
    }
    return null;
  }

  statusMessage() {
    const key = this.statusKey();
    return key ? this.#statusOf(key) : null;
  }

  #statusOf(key) {
    return Object.fromEntries(
      Object.entries(STATUS_TEXT).map(([language, table]) => [language, table[key]]),
    );
  }

  async updateConnectionStatus() {
    if (this.stopped) {
      return;
    }
    // Nothing to say before the first answer or failure.
    if (this.client && !this.loaded && this.failure === null) {
      return;
    }
    const message = this.statusMessage();
    const connected = Boolean(this.client) && this.loaded && this.failure === null;
    const fingerprint = JSON.stringify({ connected, message });
    if (fingerprint === this.lastStatus) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(connected, message ?? undefined);
      // Recorded once Gladys took it: a failed call is sent again next time.
      this.lastStatus = fingerprint;
    } catch (err) {
      logger.warn(`Cannot set the connection status: ${err.message}`);
    }
  }

  // --- Actions --------------------------------------------------------------

  /** "Test the connection": a fresh read, then its outcome (red on failure). */
  async testReport() {
    if (this.client) {
      await this.refresh();
    }
    const message = this.statusMessage();
    if (message) {
      throw new ActionFailure(message);
    }
    if (!this.loaded) {
      // The configuration changed during the test: nothing read yet.
      throw new ActionFailure(this.#statusOf('unreachable'));
    }
    const missing = this.missing.join(', ').slice(0, 80);
    return allLanguages((language) => {
      const text = TEST_TEXT[language](this.data.notes.length, this.data.tree.byId.size);
      return (
        missing ? `${text} ${MISSING_TEXT[language].replace('{names}', missing)}` : text
      ).slice(0, 200);
    });
  }

  #clientOrFail() {
    if (!this.client) {
      throw failure('unreachable');
    }
    return this.client;
  }

  /** The last read, or a fresh one when there is none yet. */
  async #data() {
    if (!this.loaded) {
      await this.refresh();
    }
    if (!this.loaded) {
      throw this.#actionError(new JoplinError(this.failure ?? 'unreachable', 'not read'));
    }
    return this.data;
  }

  /** A notebook by title or path; one created since the last read is read again. */
  async #folder(wanted) {
    let folder = findFolder((await this.#data()).tree, wanted);
    if (!folder) {
      await this.refresh();
      this.#throwIfFailing();
      folder = this.loaded ? findFolder(this.data.tree, wanted) : null;
    }
    if (!folder) {
      throw failure('notebook', { name: wanted });
    }
    return folder;
  }

  /** After a fresh read that failed, the real reason rather than "not found". */
  #throwIfFailing() {
    if (this.failure) {
      throw this.#actionError(new JoplinError(this.failure, 'read failed'));
    }
  }

  #afterWrite() {
    this.refresh().catch(() => {});
  }

  /**
   * Create a note, or a to-do (with a due date), in a notebook.
   * @param {{ title: unknown, body?: unknown, notebook?: unknown, todo?: unknown, due?: unknown, dueInMinutes?: unknown }} request
   */
  async createNote({ title, body, notebook, todo, due, dueInMinutes }) {
    const name = typeof title === 'string' ? title.trim().slice(0, 500) : '';
    if (!name) {
      throw failure('title');
    }
    const client = this.#clientOrFail();
    const now = this.now();
    let dueAt = parseDue(due, now);
    if (dueAt === null) {
      throw failure('due', { name: String(due) });
    }
    const minutes = Number(dueInMinutes);
    if (!dueAt && dueInMinutes !== undefined && dueInMinutes !== '' && minutes > 0) {
      dueAt = now + Math.round(minutes) * 60_000;
    }
    const isTodo = todo === true || todo === 'true' || dueAt > 0;
    const wanted = typeof notebook === 'string' ? notebook.trim() : '';
    let folder = null;
    if (wanted) {
      folder = await this.#folder(wanted);
    }
    let note;
    try {
      note = await client.createNote({
        title: name,
        body: typeof body === 'string' ? body.slice(0, 100_000) : '',
        ...(folder ? { parent_id: folder.id } : {}),
        ...(isTodo ? { is_todo: 1 } : {}),
        ...(dueAt ? { todo_due: dueAt } : {}),
      });
    } catch (err) {
      throw this.#actionError(err);
    }
    logger.info(isTodo ? 'To-do created' : 'Note created');
    this.#afterWrite();
    const parentId = String(note?.parent_id ?? folder?.id ?? '');
    return {
      note_id: String(note?.id ?? ''),
      note_title: name,
      notebook_name: folder?.title ?? this.data?.tree.byId.get(parentId)?.title ?? '',
    };
  }

  /**
   * Check an open to-do by its title (case-insensitive), in a notebook or in
   * all: the most urgent one when several share it.
   */
  async completeByTitle({ title, notebook }) {
    const name = typeof title === 'string' ? title.trim() : '';
    if (!name) {
      throw failure('title');
    }
    this.#clientOrFail();
    const wanted = typeof notebook === 'string' ? notebook.trim() : '';
    let noFolder = false;
    const find = (data) => {
      let ids = null;
      noFolder = false;
      if (wanted) {
        const folder = findFolder(data.tree, wanted);
        if (!folder) {
          noFolder = true;
          return null;
        }
        ids = descendants(data.tree, folder.id);
      }
      const key = name.toLocaleLowerCase();
      return summarize(
        data.notes.filter(
          (n) => (!ids || ids.has(n.parentId)) && n.title.toLocaleLowerCase() === key,
        ),
        this.now(),
      ).open[0];
    };
    let task = find(await this.#data());
    if (task) {
      try {
        return await this.#complete(task.id, task.due);
      } catch (err) {
        // Done or changed since the last read: read again, look again.
        if (err.code !== 'changed') {
          throw err;
        }
      }
    }
    // Created, renamed or done since the last read?
    await this.refresh();
    this.#throwIfFailing();
    task = this.loaded ? find(this.data) : null;
    if (noFolder) {
      throw failure('notebook', { name: wanted });
    }
    if (!task) {
      throw failure('no_task', { name });
    }
    return this.#complete(task.id, task.due);
  }

  /** Check the to-do of a widget button (its due date must not have moved). */
  async completeById(id, expectedDue) {
    this.#clientOrFail();
    return this.#complete(id, expectedDue);
  }

  async #complete(id, expectedDue) {
    const client = this.#clientOrFail();
    let fresh;
    try {
      fresh = toNote(await client.note(id));
    } catch (err) {
      if (err instanceof JoplinError && err.kind === 'not_found') {
        throw failure('gone');
      }
      throw this.#actionError(err);
    }
    if (!isOpen(fresh) || (expectedDue !== undefined && fresh.due !== expectedDue)) {
      throw failure('changed');
    }
    try {
      await client.updateNote(fresh.id, { todo_completed: this.now() });
    } catch (err) {
      throw this.#actionError(err);
    }
    logger.info('To-do checked');
    this.#afterWrite();
    return {
      note_id: fresh.id,
      task_title: fresh.title,
      notebook_name: this.data?.tree.byId.get(fresh.parentId)?.title ?? '',
      message: actionMessage('done', { name: fresh.title }),
    };
  }

  #actionError(err) {
    if (err instanceof ActionFailure) {
      return err;
    }
    const kind = err instanceof JoplinError ? err.kind : 'unreachable';
    if (kind === 'unauthorized') {
      return failure('unauthorized');
    }
    if (kind === 'timeout') {
      // The request may have reached Joplin: the change may be made.
      return failure('timeout');
    }
    if (kind === 'unreachable') {
      return failure('unreachable');
    }
    return failure('http', { detail: err.message.replace(/^[^:]*: /, '') });
  }
}
