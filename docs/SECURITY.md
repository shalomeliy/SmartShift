# Security: what matters here

The full standard is `security/STANDARD.md`; how this app meets it is `security/masha7000-controls.md`. This page is the threat list, so effort goes to the right places.

1. One team reading or changing another team's data: the team comes from `requireManager`, never from the request.
2. Burning paid API money: every paid call goes through `api/_lib/spendGuard.ts`.
3. Workers' personal data leaking through public routes or logs.
4. Secrets reaching git or the browser bundle.

Known and accepted: regular managers get the Drive token, so admin-only settings are not a data boundary.
