// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `tasks`.
//
// The use case: the kitchen tablet shows the Joplin to-dos still open, the
// overdue and due ones first, and a tap checks one without opening Joplin. For
// every to-do, or for one followed notebook (its device, in the settings).
//
// Budget (8 components, 2 texts): two tiles (open, overdue), one status list
// (the most urgent to-dos with their due date) and a "done" button for each
// of the first four. Tiles and buttons can be hidden.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { WIDGET_KEY } from './hub.js';
import { shortDate } from './joplin/model.js';
import { ActionFailure, UNTITLED, actionMessage, pick } from './texts.js';

// Action keys of the buttons: permanent once published (unique, the core
// drops a button whose key is taken).
export const DONE_ACTIONS = ['done_1', 'done_2', 'done_3', 'done_4'];
export const MAX_ROWS = 8;

export const TEXT = {
  configure: {
    en: 'Enter the address of Joplin and its token in the configuration of the integration.',
    fr: "Saisissez l'adresse de Joplin et son jeton dans la configuration de l'intégration.",
    de: 'Gib die Adresse von Joplin und sein Token in der Konfiguration der Integration ein.',
    es: 'Introduzca la dirección de Joplin y su token en la configuración de la integración.',
  },
  unknown: {
    en: 'This notebook is no longer followed: choose another device in the widget settings.',
    fr: "Ce carnet n'est plus suivi : choisissez un autre appareil dans les réglages du widget.",
    de: 'Dieses Notizbuch wird nicht mehr verfolgt: Wähle ein anderes Gerät in den Widget-Einstellungen.',
    es: 'Esta libreta ya no se sigue: elija otro dispositivo en la configuración del widget.',
  },
  noAnswer: {
    en: 'Joplin does not answer: see the configuration of the integration.',
    fr: "Joplin ne répond pas : voir la configuration de l'intégration.",
    de: 'Joplin antwortet nicht: Sieh dir die Konfiguration der Integration an.',
    es: 'Joplin no responde: consulte la configuración de la integración.',
  },
  stale: {
    en: 'Joplin does not answer: last known to-dos.',
    fr: 'Joplin ne répond pas : dernières tâches connues.',
    de: 'Joplin antwortet nicht: zuletzt bekannte Aufgaben.',
    es: 'Joplin no responde: últimas tareas conocidas.',
  },
  nothing: {
    en: 'No open to-do.',
    fr: 'Aucune tâche ouverte.',
    de: 'Keine offene Aufgabe.',
    es: 'Ninguna tarea abierta.',
  },
  open: { en: 'Open', fr: 'Ouvertes', de: 'Offen', es: 'Abiertas' },
  overdue: { en: 'Overdue', fr: 'En retard', de: 'Überfällig', es: 'Atrasadas' },
  noDue: { en: 'No due date', fr: 'Sans échéance', de: 'Ohne Fälligkeit', es: 'Sin vencimiento' },
};

const fit = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const truthy = (value) => value === true || value === 'true';

function message(text, language) {
  return {
    ttl_seconds: 300,
    components: [{ type: 'text', variant: 'body', text: pick(text, language) }],
  };
}

/** One row: the to-do, its due date (red when overdue). */
export function taskRow(task, now, language) {
  const late = task.due > 0 && task.due <= now;
  return {
    label: fit(task.title || pick(UNTITLED, language), 40),
    icon: late ? 'alert-circle' : task.due ? 'clock' : 'circle',
    value: fit(task.due ? shortDate(task.due, language, true) : pick(TEXT.noDue, language), 40),
    color: late ? WIDGET_COLORS.DANGER : WIDGET_COLORS.NEUTRAL,
  };
}

export async function get(hub, { settings = {}, language = 'en' } = {}) {
  if (!hub.client) {
    return message(TEXT.configure, language);
  }
  if (!hub.loaded) {
    return message(TEXT.noAnswer, language);
  }
  const { followed, unknown } = hub.view(settings?.device || null);
  if (unknown) {
    return message(TEXT.unknown, language);
  }
  const now = hub.now();
  const summary = hub.summary(followed);
  const components = [];
  if (hub.failure) {
    components.push({ type: 'text', variant: 'caption', text: pick(TEXT.stale, language) });
  }
  if (!truthy(settings?.hide_counters)) {
    components.push(
      {
        type: 'value',
        value: summary.open.length,
        label: pick(TEXT.open, language),
        icon: 'check-square',
      },
      {
        type: 'value',
        value: summary.overdue,
        label: pick(TEXT.overdue, language),
        icon: 'alert-circle',
        color: summary.overdue > 0 ? WIDGET_COLORS.DANGER : WIDGET_COLORS.SUCCESS,
      },
    );
  }
  if (summary.open.length === 0) {
    components.push({ type: 'text', variant: 'body', text: pick(TEXT.nothing, language) });
    return { ttl_seconds: 300, components };
  }
  components.push({
    type: 'status',
    items: summary.open.slice(0, MAX_ROWS).map((task) => taskRow(task, now, language)),
  });
  if (!hub.failure && !truthy(settings?.hide_buttons)) {
    // The due date travels with the button: a tap on a stale widget must not
    // check a to-do changed meanwhile.
    summary.open.slice(0, DONE_ACTIONS.length).forEach((task, index) => {
      components.push({
        type: 'button',
        label: fit(task.title || pick(UNTITLED, language), 24),
        icon: 'check',
        style: 'secondary',
        action: { key: DONE_ACTIONS[index], params: { id: task.id, due: task.due } },
      });
    });
  }
  return { ttl_seconds: 300, components };
}

export async function action(hub, { actionKey, params = {} }) {
  if (!DONE_ACTIONS.includes(actionKey) || typeof params?.id !== 'string') {
    throw new ActionFailure(actionMessage('gone'));
  }
  const done = await hub.completeById(
    params.id,
    Number.isFinite(params.due) ? params.due : undefined,
  );
  return done.message;
}

export const WIDGETS = {
  [WIDGET_KEY]: { get, action },
};
