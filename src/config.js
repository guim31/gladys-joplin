// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

export const REFRESH_MINUTES = ['5', '15', '30', '60'];

/** The port of the Joplin Web Clipper service (Joplin → Options → Web Clipper). */
export const DEFAULT_PORT = 41184;

export const DEFAULT_CONFIG = {
  url: '',
  token: '',
  notebooks: '',
  refresh_minutes: '15',
  language: 'fr',
};

/**
 * Turn what the user typed into the base URL of the Joplin Data API:
 * - `192.0.2.10` or `pc-salon`: http, port 41184 (the Joplin default);
 * - `192.0.2.10:41185`: http, that port;
 * - `https://joplin.example.org/api`: exactly that address (reverse proxy).
 * A pasted `/ping`, `/notes`… or `?token=` is dropped. Returns null when it is
 * not usable.
 * @param {unknown} raw
 * @returns {string | null}
 */
export function normalizeUrl(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const text = raw.trim();
  if (text === '') {
    return null;
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text);
  let url;
  try {
    url = new URL(hasScheme ? text : `http://${text}`);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.hostname === '') {
    return null;
  }
  if (url.username || url.password) {
    // Credentials in the URL would end up in logs and error messages.
    return null;
  }
  // Without a scheme nor a port, the address of the computer running Joplin.
  const port = !hasScheme && url.port === '' ? `:${DEFAULT_PORT}` : '';
  const path = url.pathname
    .replace(/\/(ping|notes|folders|tags|search|auth)(\/.*)?$/i, '')
    .replace(/\/+$/, '');
  return `${url.protocol}//${url.host}${port}${path}`;
}

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * `Maison, Travail/Projets` -> ['Maison', 'Travail/Projets'] (commas,
 * semicolons or lines; duplicates dropped, 20 at most).
 * @param {unknown} raw
 */
export function parseNotebookList(raw) {
  const seen = new Set();
  const list = [];
  for (const part of text(raw).split(/[,;\n]/)) {
    const name = part.trim().slice(0, 200);
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      list.push(name);
    }
  }
  return list.slice(0, 20);
}

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const typed = text(source.url);
  const url = normalizeUrl(typed);
  const refresh = String(source.refresh_minutes ?? '');
  return {
    url,
    urlInvalid: typed !== '' && url === null,
    // A token pasted with its parameter name works as well.
    token: text(source.token).replace(/^\??token=/i, ''),
    notebooks: parseNotebookList(source.notebooks),
    refreshMinutes: Number(
      REFRESH_MINUTES.includes(refresh) ? refresh : DEFAULT_CONFIG.refresh_minutes,
    ),
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
