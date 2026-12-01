# Joplin

Deine [Joplin](https://joplinapp.org)-Notizen und -Aufgaben in Gladys: offene und überfällige Aufgaben pro Notizbuch, die nächste Fälligkeit, eine Erinnerung, wenn eine Aufgabe fällig wird, Notizen und Aufgaben aus Szenen und ein Dashboard-Widget zum Abhaken.

Die Integration nutzt die **Data-API** von Joplin (seinen „Web Clipper“-Dienst) in deinem lokalen Netzwerk. Gelesen werden die Titel der Notizen und die Daten der Aufgaben, **nie der Inhalt einer Notiz**; geschrieben wird nur, was eine Szene oder das Widget verlangt.

Getestet mit dem Terminal-Client von Joplin 3.7.1; die Desktop-App bietet denselben Dienst. Rückmeldungen sind willkommen.

## Voraussetzungen

- Joplin, **gestartet**: die Desktop-App (Windows, macOS, Linux) oder der Terminal-Client auf einem Server (`joplin server start`). Ist Joplin geschlossen, sieht Gladys nichts.
- Der Web-Clipper-Dienst ist aktiviert: in Joplin **Werkzeuge → Optionen → Web Clipper → Web-Clipper-Dienst aktivieren**. Das Token steht unter **Erweiterte Optionen** auf derselben Seite. Im Terminal-Client zeigt `joplin config api.token` es an.
- Joplin **lauscht nur auf seinem eigenen Rechner** (`127.0.0.1:41184`). Damit Gladys es erreicht, starte auf diesem Rechner eine Portweiterleitung, die Port 41185 zum Netzwerk öffnet und die Anfragen an Joplin weitergibt:
  - Linux oder macOS: `socat TCP-LISTEN:41185,fork,reuseaddr TCP:127.0.0.1:41184`
  - Windows (Eingabeaufforderung als Administrator): `netsh interface portproxy add v4tov4 listenport=41185 listenaddress=0.0.0.0 connectport=41184 connectaddress=127.0.0.1`, dann Port 41185 in der Firewall freigeben.
  - Läuft Gladys auf demselben Rechner wie Joplin, ist die Weiterleitung trotzdem nötig: Die Integration läuft in ihrem eigenen Container.
- Das Token gibt vollen Zugriff auf deine Notizen: Öffne die Weiterleitung nur für dein lokales Netzwerk, nie zum Internet.

## Konfiguration

In Gladys **Integrationen → Joplin → Konfiguration**:

- **Joplin-Adresse**: der Rechner, auf dem Joplin läuft, und der Port der Weiterleitung, z. B. `192.168.1.50:41185`. Ohne Port wird 41184 verwendet. Eine `https://`-Adresse hinter einem Reverse-Proxy geht auch.
- **Web-Clipper-Token**: aus Joplin kopiert.
- **Verfolgte Notizbücher**: ein Gerät pro Notizbuch, Unter-Notizbücher inbegriffen. Titel oder Pfade, durch Kommas getrennt, z. B. `Zuhause, Arbeit/Projekte`. Leer: alle Notizbücher der obersten Ebene. Höchstens 20.
- **Joplin lesen alle**: 5, 15 (Standard), 30 oder 60 Minuten. Die Erinnerungen warten nicht auf ein Lesen.
- **Sprache der Namen und Meldungen**: standardmäßig Französisch.

**Verbindung testen** liest Joplin sofort und nennt die Zahl der Notizen und Notizbücher sowie die nicht gefundenen verfolgten Notizbücher.

## Geräte

Öffne **Entdecken** und füge die gewünschten Geräte hinzu:

- **Joplin**: _Notizen_ (Zahl der Notizen und Aufgaben) und _Zuletzt geänderte Notiz_ (ihr Titel).
- Ein Gerät pro verfolgtem Notizbuch: _Offene Aufgaben_, _Überfällige Aufgaben_ (Fälligkeit überschritten) und _Nächste Fälligkeit_ (Datum und Titel der nächsten fälligen Aufgabe).

Die Zähler folgen jedem Lesen, die Zahl der überfälligen Aufgaben ändert sich zur Fälligkeitszeit. Die Namen der Funktionen werden beim Hinzufügen festgelegt: Ändere die Sprache vorher.

## Dashboard-Widget

**Joplin-Aufgaben** zeigt zwei Kacheln (offen, überfällig), die dringendsten offenen Aufgaben (überfällige in Rot, dann nach Fälligkeit) und eine **Abhaken**-Taste für jede der ersten vier. Einstellungen: ein Notizbuch-Gerät (leer: alle Aufgaben), Zähler ausblenden, Tasten ausblenden. Eine Taste tut nichts, wenn die Aufgabe inzwischen in Joplin geändert wurde.

## Szenen-Auslöser

**Joplin-Aufgabe fällig**: Die Fälligkeit (Alarm) einer offenen Aufgabe ist erreicht. Die Integration wacht zur Fälligkeitszeit auf, liest die Aufgabe erneut (erledigt oder verschoben: keine Erinnerung) und löst dann aus. Filter: ein Notizbuch-Gerät (leer: alle); eine Aufgabe eines verfolgten Unter-Notizbuchs trägt das Gerät dieses Unter-Notizbuchs. Variablen: Titel der Aufgabe, Notizbuch, Fälligkeit (`2026-12-24 18:00`), Notiz-ID.

Eine Aufgabe, die weniger als ein Lesen vor ihrer Fälligkeit erstellt oder verschoben wurde, wird beim nächsten Lesen gemeldet. Eine Erinnerung, die Joplin oder Gladys nicht annehmen kann, wird sechs Stunden lang erneut versucht und dann verworfen. Bei der Installation schon vergangene Fälligkeiten werden nicht gemeldet.

## Szenen-Aktionen

- **Joplin-Notiz oder -Aufgabe erstellen**: Titel, Inhalt (Markdown, optional), Notizbuch (Titel oder Pfad; leer: Wahl von Joplin), _Aufgabe_, Fälligkeit (`2026-12-24 18:00`, `24/12/2026 18:00`, `2026-12-24` für 9:00 oder `18:00` für heute oder morgen) oder fällig in N Minuten. Eine Fälligkeit macht sie zur Aufgabe. Ausgaben: Notiz-ID, Titel, Notizbuch.
- **Joplin-Aufgabe abhaken**: die offene Aufgabe mit diesem Titel (Großschreibung egal), in einem Notizbuch oder in allen; die dringendste, wenn mehrere ihn teilen. Ausgaben: Notiz-ID, Titel, Notizbuch.

Ein Fehler (unbekanntes Notizbuch, Fälligkeit nicht verstanden, Aufgabe nicht gefunden, Joplin antwortet nicht) wird rot angezeigt, mit seinem Grund.

## Szenen-Beispiele

- Die Waschmaschine ist fertig: Aufgabe „Wäsche aufhängen“ fällig in 15 Minuten erstellen.
- **Joplin-Aufgabe fällig** im Notizbuch _Zuhause_: den Titel der Aufgabe über den Lautsprecher ansagen.
- Der Sensor der Mülltonne sieht sie draußen: Aufgabe „Müll rausbringen“ abhaken.

## Fehlerbehebung

- _Joplin antwortet nicht_: Läuft Joplin, ist der Web-Clipper-Dienst aktiv, die Weiterleitung gestartet und der Port in der Firewall offen? Von einem anderen Rechner muss `http://<Adresse>:41185/ping` mit `JoplinClipperServer` antworten.
- _Joplin hat das Token abgelehnt_: Kopiere es erneut (Optionen → Web Clipper → Erweiterte Optionen).
- _Diese Adresse antwortet nicht wie Joplin_: Der Port führt zu einem anderen Dienst.
- Ein Notizbuch fehlt: Prüfe seinen Titel mit **Verbindung testen**; ein Pfad wird `Eltern/Kind` geschrieben.
- Logs: **Integrationen → Joplin → Logs**; `LOG_LEVEL=debug` für mehr Details.

## Grenzen

- Joplin muss laufen, damit Gladys es sieht: Eine geschlossene Desktop-App ergibt „Joplin antwortet nicht“.
- Der Inhalt der Notizen wird nie gelesen; Schlagwörter, Anhänge und Joplin Cloud werden nicht genutzt.
- Jedes Lesen listet alle Notizen (nur Titel und Daten, 100 pro Anfrage): Bei Zehntausenden Notizen wähle ein längeres Intervall.
- Ein Joplin-Profil pro Installation.
- Nicht mit Joplin oder seinen Autoren verbunden.
