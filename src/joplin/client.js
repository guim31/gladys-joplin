// -----------------------------------------------------------------------------
// The Joplin Data API (the "Web Clipper" service of the Joplin desktop app or
// terminal client), the few calls the integration needs, authenticated by the
// token of Joplin → Options → Web Clipper, sent as `?token=`.
//
// Facts checked on a real Joplin CLI 3.7.1 (`joplin server start`), see
// test/fixtures/joplin/3.7.1/:
// - The service listens on 127.0.0.1 only: another machine (or the Gladys
//   container) reaches it through a forwarder (socat, SSH tunnel, proxy).
// - `GET /ping` answers `JoplinClipperServer` (text), without a token.
// - A wrong or missing token is a 403 `{ error: 'Invalid "token" parameter…' }`;
//   an unknown id or route a 404 `{ error: 'Not Found…' }`. Errors carry the
//   stack trace of Joplin: only their first line is kept.
// - Lists are pages of 100 at most (`limit` > 100 is a 500), `{ items,
//   has_more }`, `page` from 1. Notes in the trash and conflicts are left out.
// - `fields=` picks the columns; times are milliseconds since the epoch,
//   `todo_due` and `todo_completed` 0 when unset.
// - POST /notes accepts any `parent_id`, even an unknown one: the notebook is
//   checked before. Without one, Joplin picks the notebook selected last.
// - PUT /notes/:id moves `updated_time` and `user_updated_time`.
// -----------------------------------------------------------------------------

export const DEFAULT_TIMEOUT = 15_000;
export const PAGE_SIZE = 100;
// 50,000 notes: past that, the read stops rather than loop for ever.
export const MAX_PAGES = 500;

export const NOTE_FIELDS = 'id,parent_id,title,is_todo,todo_due,todo_completed,user_updated_time';
export const FOLDER_FIELDS = 'id,parent_id,title';

export class JoplinError extends Error {
  /**
   * @param {'unreachable' | 'unauthorized' | 'not_found' | 'timeout' | 'http' | 'invalid' | 'redirect'} kind
   * @param {string} message never carries the token (it travels in the URL)
   * @param {number} [status]
   */
  constructor(kind, message, status) {
    super(message);
    this.name = 'JoplinError';
    this.kind = kind;
    this.status = status;
  }
}

/** The first line of a Joplin error, without its stack trace. */
export function errorDetail(body) {
  const raw = typeof body?.error === 'string' ? body.error : '';
  return raw.split('\n')[0].replace(/:\s*$/, '').trim().slice(0, 150);
}

export class JoplinClient {
  /**
   * @param {object} options
   * @param {string} options.url normalized base URL (see normalizeUrl)
   * @param {string} options.token
   * @param {typeof fetch} [options.fetch]
   * @param {number} [options.timeout]
   */
  constructor({ url, token, fetch: fetchImpl, timeout }) {
    this.url = url;
    this.token = token;
    this.fetch = fetchImpl ?? globalThis.fetch;
    this.timeout = timeout ?? DEFAULT_TIMEOUT;
  }

  #address(path, query = {}, withToken = true) {
    const params = new URLSearchParams(query);
    if (withToken) {
      params.set('token', this.token);
    }
    const search = params.toString();
    return `${this.url}${path}${search ? `?${search}` : ''}`;
  }

  /** The response of a request, checked; the caller reads its body. */
  async #request(method, path, { query, body, withToken = true } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    let response;
    try {
      response = await this.fetch(this.#address(path, query, withToken), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeout),
        // Never followed: the token is in the URL, it would go along.
        redirect: 'manual',
      });
    } catch (err) {
      throw this.#network(err);
    }
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel().catch(() => {});
      throw new JoplinError('redirect', 'Joplin redirects elsewhere', response.status);
    }
    if (!response.ok) {
      let parsed = null;
      try {
        parsed = JSON.parse(await response.text());
      } catch {
        // the status alone tells enough
      }
      const detail = errorDetail(parsed);
      const kind =
        response.status === 403 || response.status === 401
          ? 'unauthorized'
          : response.status === 404
            ? 'not_found'
            : 'http';
      throw new JoplinError(
        kind,
        `Joplin answered ${response.status}${detail ? `: ${detail}` : ''}`,
        response.status,
      );
    }
    return response;
  }

  #network(err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      return new JoplinError('timeout', `No answer from Joplin within ${this.timeout} ms`);
    }
    // The code only (ECONNREFUSED…): a message may quote the URL, token included.
    const cause = err?.cause?.code ?? 'error';
    return new JoplinError('unreachable', `Joplin unreachable (${cause})`);
  }

  async #json(method, path, options) {
    const response = await this.#request(method, path, options);
    try {
      return JSON.parse(await response.text());
    } catch {
      throw new JoplinError('invalid', 'The answer is not JSON: is this the Joplin API?');
    }
  }

  /** Checks the address answers like Joplin (no token needed). */
  async ping() {
    const response = await this.#request('GET', '/ping', { withToken: false });
    const text = (await response.text()).trim();
    if (text !== 'JoplinClipperServer') {
      throw new JoplinError('invalid', 'This address does not answer like Joplin');
    }
  }

  /** Every page of a list, the items in order. */
  async #all(path, query) {
    const items = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const body = await this.#json('GET', path, {
        query: { ...query, limit: String(PAGE_SIZE), page: String(page) },
      });
      if (!body || !Array.isArray(body.items)) {
        throw new JoplinError('invalid', 'Unexpected list: is this the Joplin API?');
      }
      items.push(...body.items);
      if (!body.has_more) {
        return items;
      }
    }
    return items;
  }

  folders() {
    return this.#all('/folders', {
      fields: FOLDER_FIELDS,
      order_by: 'created_time',
      order_dir: 'ASC',
    });
  }

  /** Every note (titles and to-do fields only, never the body), oldest first. */
  notes() {
    // Ordered by creation: an edit during the read moves no note between pages.
    return this.#all('/notes', {
      fields: NOTE_FIELDS,
      order_by: 'created_time',
      order_dir: 'ASC',
    });
  }

  note(id) {
    return this.#json('GET', `/notes/${encodeURIComponent(id)}`, {
      query: { fields: NOTE_FIELDS },
    });
  }

  /** @param {{ title: string, body?: string, parent_id?: string, is_todo?: number, todo_due?: number }} note */
  createNote(note) {
    return this.#json('POST', '/notes', { body: note });
  }

  updateNote(id, fields) {
    return this.#json('PUT', `/notes/${encodeURIComponent(id)}`, { body: fields });
  }
}
