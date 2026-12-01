// -----------------------------------------------------------------------------
// Joplin -> Gladys devices, all read only:
// - "Joplin" (`joplin:main`): notes, latest changed note;
// - one per followed notebook (`notebook:<folder id>`): open to-dos, overdue
//   to-dos, next due date (sub-notebooks included).
// Notes and to-dos are written through the scene actions.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CAT,
  DEVICE_FEATURE_TYPES as TYPE,
} from '@gladysassistant/integration-sdk';
import { shortDate } from './joplin/model.js';
import { NAMES, NONE, UNTITLED, pick } from './texts.js';

export const MAIN_TYPE = 'joplin';
export const MAIN_ID = 'main';
export const NOTEBOOK_TYPE = 'notebook';

const MAX_COUNT = 10_000_000;

export const mainIds = (gladys) => gladys.externalIds(MAIN_TYPE, MAIN_ID);
export const notebookIds = (gladys, folderId) => gladys.externalIds(NOTEBOOK_TYPE, folderId);

const counter = (name, externalId) => ({
  name,
  external_id: externalId,
  category: CAT.COUNTER_SENSOR,
  type: TYPE.SENSOR.INTEGER,
  read_only: true,
  has_feedback: false,
  min: 0,
  max: MAX_COUNT,
  keep_history: true,
});

const text = (name, externalId) => ({
  name,
  external_id: externalId,
  category: CAT.TEXT,
  type: TYPE.TEXT.TEXT,
  read_only: true,
  has_feedback: false,
  min: 0,
  max: 0,
  keep_history: false,
});

const titleOf = (note, language) => (note?.title || pick(UNTITLED, language)).slice(0, 200);

export function buildMainDevice(gladys, language, url) {
  const names = pick(NAMES, language);
  const ids = mainIds(gladys);
  return {
    name: 'Joplin',
    external_id: ids.device,
    model: 'Joplin',
    should_poll: false,
    features: [
      counter(names.notes, ids.feature('notes')),
      text(names.latest, ids.feature('latest')),
    ],
    params: [{ name: 'JOPLIN_URL', value: url }],
  };
}

export function buildMainStates(gladys, { notes, latest }, language) {
  const ids = mainIds(gladys);
  return [
    { device_feature_external_id: ids.feature('notes'), state: notes },
    {
      device_feature_external_id: ids.feature('latest'),
      text: latest ? titleOf(latest, language) : pick(NONE, language),
    },
  ];
}

/**
 * @param {object} gladys
 * @param {{ id: string, title: string }} folder
 * @param {string} path the path of the notebook (`Maison/Courses`)
 * @param {string} language
 */
export function buildNotebookDevice(gladys, folder, path, language) {
  const names = pick(NAMES, language);
  const ids = notebookIds(gladys, folder.id);
  return {
    name: (folder.title || pick(UNTITLED, language)).slice(0, 100),
    external_id: ids.device,
    model: 'Joplin notebook',
    should_poll: false,
    features: [
      counter(names.open, ids.feature('open')),
      counter(names.overdue, ids.feature('overdue')),
      text(names.next, ids.feature('next')),
    ],
    params: [{ name: 'JOPLIN_NOTEBOOK', value: path.slice(0, 200) }],
  };
}

/** `2 déc., 18:00 · Sortir les poubelles`, or "Aucune". */
export function nextDueText(next, language) {
  if (!next) {
    return pick(NONE, language);
  }
  return `${shortDate(next.due, language)} · ${titleOf(next, language)}`.slice(0, 200);
}

export function buildNotebookStates(gladys, folderId, summary, language) {
  const ids = notebookIds(gladys, folderId);
  return [
    { device_feature_external_id: ids.feature('open'), state: summary.open.length },
    { device_feature_external_id: ids.feature('overdue'), state: summary.overdue },
    { device_feature_external_id: ids.feature('next'), text: nextDueText(summary.next, language) },
  ];
}

/** `ext:…:<type>:<id>` -> { type, id }; null when not ours. */
export function parseExternalId(gladys, externalId) {
  if (typeof externalId !== 'string') {
    return null;
  }
  for (const type of [MAIN_TYPE, NOTEBOOK_TYPE]) {
    const prefix = gladys.externalId(`${type}:`);
    if (externalId.startsWith(prefix)) {
      const id = externalId.slice(prefix.length).split(':')[0];
      return id === '' ? null : { type, id };
    }
  }
  return null;
}
