# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

What the integration holds: the Joplin address and the Web Clipper token, kept
by Gladys in the integration configuration (never logged, never written to
`/data`). The token travels as a query parameter, as the Joplin Data API
requires: error messages and logs never include a URL. `/data` holds a small
JSON file with the time up to which due-date reminders were announced. The
container only talks to the Joplin address, over HTTP or HTTPS. With the token
it reads the notebooks and the titles and to-do fields of the notes (never the
body of a note), and it writes only what a scene or the widget asks for: a new
note or to-do, or a to-do marked as done. It never deletes nor moves anything.
The token gives full access to the notes: keep the forwarder that exposes
Joplin to the local network only.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and Joplin itself (see the
[Joplin security policy](https://github.com/laurent22/joplin/security/policy)).
