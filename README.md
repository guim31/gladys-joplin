# Joplin for Gladys Assistant

A [Gladys Assistant](https://gladysassistant.com) integration for
[Joplin](https://joplinapp.org), the open-source note-taking and to-do
application: follow the open and overdue to-dos of your notebooks, get a scene
trigger when a to-do falls due, create notes and to-dos from scenes and check
them off from the dashboard. Local only, through the Joplin Data API (the Web
Clipper service).

Tested against a real Joplin terminal client 3.7.1 (`joplin server start`); the
desktop app exposes the same API but was not tested: feedback welcome.

## Features

- **Devices**: a _Joplin_ device (notes, latest changed note) and one device per
  followed notebook, sub-notebooks included (open to-dos, overdue to-dos, next
  due date).
- **Scene trigger**: _Joplin to-do due_, fired at the due time (alarm) of an
  open to-do, after checking it again in Joplin; filter by notebook.
- **Scene actions**: _Create a Joplin note or to-do_ (title, Markdown body,
  notebook, due date or due in N minutes) and _Check a Joplin to-do_ by its
  title. Failures are shown in red, with their reason.
- **Dashboard widget**: _Joplin to-dos_, the most urgent open to-dos with a
  button to check each of the first four.
- English, French, German and Spanish.

## Requirements

- Gladys Assistant 5.1.0 or later.
- Joplin running (desktop app or terminal client), with the Web Clipper service
  enabled and its token.
- Joplin listens on `127.0.0.1` only: a port forwarder (`socat`, `netsh
interface portproxy`, a reverse proxy) on the Joplin computer must make it
  reachable from Gladys. See the [user guide](docs/en.md#prerequisites).

## Installation

1. In Gladys, open **Integrations → Install from GitHub** and enter
   `https://github.com/guim31/gladys-joplin` (or find **Joplin** in the
   catalog).
2. In **Configuration**, enter the address of the forwarder
   (`192.168.1.50:41185`), the Web Clipper token and, if you want, the
   notebooks to follow. Save.
3. Add the devices from the **Discover** tab.

The user guide is in [`docs/en.md`](docs/en.md) (also in
[French](docs/fr.md), [German](docs/de.md) and [Spanish](docs/es.md)); Gladys
links it from the Configuration screen.

## How it works

Joplin pushes nothing. The container reads it every 5 to 60 minutes (15 by
default) on its own timer (`should_poll: false`): two paged lists of 100
items, the notebooks and every note with its title and to-do fields only —
**the bodies of the notes are never read**. A second timer wakes up at the next
known due date, reads that to-do again and fires the reminder. The time up to
which reminders were announced is kept in `/data/joplin-state.json`, so a
restart announces nothing twice.

## Limitations

- Joplin must be running: a closed desktop app is "Joplin does not answer".
- A to-do created or moved shortly before its due date is announced at the next
  read; a reminder that cannot be delivered for six hours is dropped.
- Tags, attachments, note contents and Joplin Cloud are not used. One Joplin
  profile per installation.
- Each read lists every note: with tens of thousands of notes, prefer a longer
  interval.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run against the SDK's fake Gladys and a fake Joplin answering with
bodies recorded on a real Joplin CLI 3.7.1 (`test/fixtures/joplin/`).

## Credits

- [Joplin](https://github.com/laurent22/joplin), by Laurent Cozic and the
  Joplin contributors (AGPL-3.0): this integration only talks to its Data API
  and contains none of its code.
- The cover shows the Joplin logo, from the
  [Joplin repository](https://github.com/laurent22/joplin/tree/dev/Assets).
- Built from the structure of
  [guim31/gladys-trilium](https://github.com/guim31/gladys-trilium).

## Disclaimer

This project is not affiliated with, endorsed or sponsored by Joplin or its
authors.

## License

Apache-2.0, see [`LICENSE`](LICENSE).
