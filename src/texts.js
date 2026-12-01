// -----------------------------------------------------------------------------
// Every text the container produces, in the four languages of the Gladys
// interface, with the words of the Joplin interface (fr "carnet", "tâche",
// de "Notizbuch", "Aufgabe", es "libreta", "tarea"). German says "du",
// Spanish "usted" (test/i18n.test.js).
// -----------------------------------------------------------------------------

export const LANGS = ['en', 'fr', 'de', 'es'];

// Feature names (frozen by Gladys at creation).
export const NAMES = {
  en: {
    notes: 'Notes',
    latest: 'Latest changed note',
    open: 'Open to-dos',
    overdue: 'Overdue to-dos',
    next: 'Next due date',
  },
  fr: {
    notes: 'Notes',
    latest: 'Dernière note modifiée',
    open: 'Tâches ouvertes',
    overdue: 'Tâches en retard',
    next: 'Prochaine échéance',
  },
  de: {
    notes: 'Notizen',
    latest: 'Zuletzt geänderte Notiz',
    open: 'Offene Aufgaben',
    overdue: 'Überfällige Aufgaben',
    next: 'Nächste Fälligkeit',
  },
  es: {
    notes: 'Notas',
    latest: 'Última nota modificada',
    open: 'Tareas abiertas',
    overdue: 'Tareas atrasadas',
    next: 'Próximo vencimiento',
  },
};

/** The "Latest changed note" of an empty Joplin, the "Next due date" of none. */
export const NONE = { en: 'None', fr: 'Aucune', de: 'Keine', es: 'Ninguna' };
export const UNTITLED = { en: 'Untitled', fr: 'Sans titre', de: 'Ohne Titel', es: 'Sin título' };

export const STATUS_TEXT = {
  en: {
    none: 'Enter the address of Joplin and its Web Clipper token in the configuration.',
    invalid: 'The Joplin address is not valid: enter an address like 192.168.1.50:41185.',
    token: 'Enter the token of Joplin (Options → Web Clipper → Advanced options).',
    unauthorized: 'Joplin refused the token: copy it again from Options → Web Clipper.',
    unreachable:
      'Joplin does not answer: check that it runs, its Web Clipper service is on and reachable from Gladys.',
    error: 'Joplin answered with an error: see the logs of the integration.',
    invalid_answer: 'This address does not answer like Joplin: check the address and the port.',
    redirect: 'Joplin answers at another address: check the address (http or https?).',
  },
  fr: {
    none: "Saisissez l'adresse de Joplin et le jeton de son Web Clipper dans la configuration.",
    invalid:
      "L'adresse de Joplin n'est pas valide : saisissez une adresse comme 192.168.1.50:41185.",
    token: 'Saisissez le jeton de Joplin (Options → Web Clipper → Options avancées).',
    unauthorized: 'Joplin a refusé le jeton : recopiez-le depuis Options → Web Clipper.',
    unreachable:
      'Joplin ne répond pas : vérifiez qu’il tourne, que son service Web Clipper est actif et joignable depuis Gladys.',
    error: "Joplin a répondu par une erreur : consultez les journaux de l'intégration.",
    invalid_answer: "Cette adresse ne répond pas comme Joplin : vérifiez l'adresse et le port.",
    redirect: "Joplin répond à une autre adresse : vérifiez l'adresse (http ou https ?).",
  },
  de: {
    none: 'Gib in der Konfiguration die Adresse von Joplin und das Token seines Web Clippers ein.',
    invalid: 'Die Joplin-Adresse ist ungültig: Gib eine Adresse wie 192.168.1.50:41185 ein.',
    token: 'Gib das Token von Joplin ein (Optionen → Web Clipper → Erweiterte Optionen).',
    unauthorized: 'Joplin hat das Token abgelehnt: Kopiere es erneut aus Optionen → Web Clipper.',
    unreachable:
      'Joplin antwortet nicht: Prüfe, ob es läuft und sein Web-Clipper-Dienst aktiv und von Gladys erreichbar ist.',
    error: 'Joplin hat mit einem Fehler geantwortet: Sieh dir die Logs der Integration an.',
    invalid_answer: 'Diese Adresse antwortet nicht wie Joplin: Prüfe Adresse und Port.',
    redirect: 'Joplin antwortet unter einer anderen Adresse: Prüfe die Adresse (http oder https?).',
  },
  es: {
    none: 'Introduzca la dirección de Joplin y el token de su Web Clipper en la configuración.',
    invalid:
      'La dirección de Joplin no es válida: introduzca una dirección como 192.168.1.50:41185.',
    token: 'Introduzca el token de Joplin (Opciones → Web Clipper → Opciones avanzadas).',
    unauthorized: 'Joplin rechazó el token: cópielo de nuevo desde Opciones → Web Clipper.',
    unreachable:
      'Joplin no responde: compruebe que esté en marcha y que su servicio Web Clipper esté activo y accesible desde Gladys.',
    error: 'Joplin respondió con un error: consulte los registros de la integración.',
    invalid_answer: 'Esta dirección no responde como Joplin: compruebe la dirección y el puerto.',
    redirect: 'Joplin responde en otra dirección: compruebe la dirección (¿http o https?).',
  },
};

/** "Test the connection" once Joplin answered. */
export const TEST_TEXT = {
  en: (notes, notebooks) => `Connected to Joplin: ${notes} note(s), ${notebooks} notebook(s).`,
  fr: (notes, notebooks) => `Connecté à Joplin : ${notes} note(s), ${notebooks} carnet(s).`,
  de: (notes, notebooks) => `Mit Joplin verbunden: Notizen: ${notes}, Notizbücher: ${notebooks}.`,
  es: (notes, notebooks) => `Conectado a Joplin: ${notes} nota(s), ${notebooks} libreta(s).`,
};

/** Appended to the test when followed notebooks are not found. */
export const MISSING_TEXT = {
  en: 'Notebooks not found: {names}',
  fr: 'Carnets introuvables : {names}',
  de: 'Notizbücher nicht gefunden: {names}',
  es: 'Libretas no encontradas: {names}',
};

export const INIT_FAILED = {
  en: 'The integration could not start: see its logs.',
  fr: "L'intégration n'a pas pu démarrer : consultez ses journaux.",
  de: 'Die Integration konnte nicht starten: Sieh dir ihre Logs an.',
  es: 'La integración no pudo iniciarse: consulte sus registros.',
};

// Messages of the scene and widget actions. `{name}` is a title, `{detail}`
// the reason Joplin gave.
export const ACTION_TEXT = {
  en: {
    timeout: 'Joplin answered too late: the change may have been made anyway.',
    http: 'Joplin refused: {detail}',
    unreachable: 'Joplin does not answer: nothing was done.',
    unauthorized: 'Joplin refused the token: nothing was done.',
    notebook: 'No notebook "{name}" in Joplin.',
    title: 'Enter a title.',
    due: 'Due date not understood: "{name}" (e.g. 2026-12-24 18:00, or 18:00).',
    no_task: 'No open to-do "{name}" in Joplin.',
    gone: 'This to-do no longer exists in Joplin.',
    changed: 'This to-do changed in Joplin meanwhile: nothing was done.',
    created: 'Note "{name}" created.',
    created_todo: 'To-do "{name}" created.',
    done: 'To-do "{name}" done.',
  },
  fr: {
    timeout: 'Joplin a répondu trop tard : le changement a peut-être été fait quand même.',
    http: 'Joplin a refusé : {detail}',
    unreachable: "Joplin ne répond pas : rien n'a été fait.",
    unauthorized: "Joplin a refusé le jeton : rien n'a été fait.",
    notebook: 'Aucun carnet « {name} » dans Joplin.',
    title: 'Saisissez un titre.',
    due: 'Échéance non comprise : « {name} » (ex. 2026-12-24 18:00, ou 18:00).',
    no_task: 'Aucune tâche ouverte « {name} » dans Joplin.',
    gone: "Cette tâche n'existe plus dans Joplin.",
    changed: "Cette tâche a changé dans Joplin entre-temps : rien n'a été fait.",
    created: 'Note « {name} » créée.',
    created_todo: 'Tâche « {name} » créée.',
    done: 'Tâche « {name} » terminée.',
  },
  de: {
    timeout: 'Joplin hat zu spät geantwortet: Die Änderung wurde vielleicht trotzdem gemacht.',
    http: 'Joplin hat abgelehnt: {detail}',
    unreachable: 'Joplin antwortet nicht: Es wurde nichts getan.',
    unauthorized: 'Joplin hat das Token abgelehnt: Es wurde nichts getan.',
    notebook: 'Kein Notizbuch „{name}“ in Joplin.',
    title: 'Gib einen Titel ein.',
    due: 'Fälligkeit nicht verstanden: „{name}“ (z. B. 2026-12-24 18:00 oder 18:00).',
    no_task: 'Keine offene Aufgabe „{name}“ in Joplin.',
    gone: 'Diese Aufgabe gibt es in Joplin nicht mehr.',
    changed: 'Diese Aufgabe wurde inzwischen in Joplin geändert: Es wurde nichts getan.',
    created: 'Notiz „{name}“ erstellt.',
    created_todo: 'Aufgabe „{name}“ erstellt.',
    done: 'Aufgabe „{name}“ erledigt.',
  },
  es: {
    timeout: 'Joplin respondió demasiado tarde: puede que el cambio se haya hecho de todos modos.',
    http: 'Joplin rechazó: {detail}',
    unreachable: 'Joplin no responde: no se ha hecho nada.',
    unauthorized: 'Joplin rechazó el token: no se ha hecho nada.',
    notebook: 'No hay ninguna libreta «{name}» en Joplin.',
    title: 'Introduzca un título.',
    due: 'Vencimiento no entendido: «{name}» (p. ej. 2026-12-24 18:00, o 18:00).',
    no_task: 'No hay ninguna tarea abierta «{name}» en Joplin.',
    gone: 'Esta tarea ya no existe en Joplin.',
    changed: 'Esta tarea cambió en Joplin mientras tanto: no se ha hecho nada.',
    created: 'Nota «{name}» creada.',
    created_todo: 'Tarea «{name}» creada.',
    done: 'Tarea «{name}» terminada.',
  },
};

/** A coded message in every language, details filled in, 200 characters at most. */
export function actionMessage(code, values = {}) {
  return Object.fromEntries(
    LANGS.map((language) => {
      const table = ACTION_TEXT[language];
      return [
        language,
        (table[code] ?? table.unreachable)
          .replace('{name}', () => String(values.name ?? '').slice(0, 80))
          .replace('{detail}', () => String(values.detail ?? ''))
          .slice(0, 200),
      ];
    }),
  );
}

/**
 * A failed action: Gladys shows the message of what a handler throws in red
 * (and what it returns in green), in the language of the user.
 */
export class ActionFailure extends Error {
  /** @param {Record<string, string>} text */
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const failure = (code, values) =>
  Object.assign(new ActionFailure(actionMessage(code, values)), { code });

export const pick = (table, language) => table[language] ?? table.en;

/** One text of every language: `(language) => text`. */
export const allLanguages = (render) =>
  Object.fromEntries(LANGS.map((language) => [language, render(language)]));
