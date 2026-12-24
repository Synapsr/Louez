# Management account passkeys

Passkeys are an additional sign-in method for Louez management accounts. Storefront customer sessions are independent and do not use this feature.

## Deployment

Apply `packages/db/src/migrations/0079_passkeys.sql` through the normal migration runner before serving the new application. It adds the `passkey` table and expands `verification.value` to `text` for WebAuthn challenge payloads. Docker installations run committed migrations at startup.

`AUTH_URL` must match the public management origin, including the port in local development. No additional variable or external service is required. Browsers require HTTPS, except for trusted loopback origins such as `http://localhost:3000`.

The relying-party ID is the hostname of `AUTH_URL`, without a port. It deliberately does not include sibling storefront subdomains. Changing the management hostname requires users to register new keys; keep an existing sign-in method available during a domain move. Builds can omit runtime configuration; an empty origin allowlist prevents verification if `AUTH_URL` is still missing at runtime.

## Experience

- After a recent Google or email sign-in, users without a registered key receive an optional card at the bottom right on compatible, secure browsers. It does not take focus or block the dashboard; its action opens the browser's native creation flow directly. A built-in platform authenticator is not required: the browser can offer a synced provider, phone, or security key.
- The invitation waits for visible onboarding panels, dialogs, notifications, and form editing to finish. Hidden or inert widgets (including Gleap's mounted but hidden AI dialog) must not block it. It retries when the screen is available and expires with the ten-minute enrollment window. Choosing “Later” suppresses it for 30 days per account/browser; simply displaying it does not consume the invitation. Keys can always be added or removed from the account page.
- On `/login`, the email field offers the browser's passkeys in its autofill (WebAuthn conditional mediation): the field carries `autocomplete="username webauthn"` while the autofill runs, and `email` otherwise (`username` on the password step). `/signup` runs it only for a browser that has signed in before. The password step does the same in sign-in mode. No OS dialog opens until the person picks a passkey from the autofill.
- Each view sends one `GET /api/auth/passkey/generate-authenticate-options`. While the tab stays visible, the challenge is renewed every four minutes, under Better Auth's five-minute challenge life. A dismissed sheet is offered again at most three times per view. A rate-limited, cancelled or unsupported request stays silent. Only a real failure shows a message: a key deleted at Louez (`PASSKEY_NOT_FOUND`, also reported to the browser through `PublicKeyCredential.signalUnknownCredential` where available), an expired challenge, or a rejected signature.
- The « Utiliser une clé d’accès » link opens the browser's chooser explicitly. It pauses the autofill while it runs, and the autofill takes over again afterwards. `components/auth/util.passkey-ceremony.ts` keeps one ceremony at a time, because Better Auth keeps one challenge cookie per browser.
- Passkeys are offered only where a ceremony can succeed: WebAuthn in a secure context, in the top frame, on `AUTH_URL`'s origin (`PASSKEY_ORIGIN`). Elsewhere (a storefront domain, an embed, plain HTTP) neither the autofill nor the link appears.
- A « Dernière utilisée » badge marks the method this browser used last, on `/login` only. Better Auth's `lastLoginMethod` plugin writes it to the `<prefix>.last_used_login_method` cookie with the session: the method name only, not httpOnly, 30 days. The server reads it to badge that method and to open the matching step. The demo stores' throwaway sign-ins do not write it.
- WebAuthn does not expose a silent inventory of the device's credentials. The browser's chooser and the server's verification decide whether a credential is usable.
- Removal revokes the credential at Louez; users can separately remove its copy from their credential manager. It does not sign out existing sessions.

### Known limits

- A conditional request already waiting in the browser cannot be aborted when its step unmounts: SimpleWebAuthn keeps its abort controller private, and this app does not depend on `@simplewebauthn/browser` directly. The next ceremony aborts it, or leaving the page does. Until then it can only surface in a field whose `autocomplete` ends in `webauthn`, and the steps set that token only while their own autofill runs.
- `generate-authenticate-options` is limited to 20 requests a minute per IP (`packages/auth/src/rate-limit.ts`), and each request writes a challenge row. Visitors behind a shared IP (an office, CGNAT) share that budget. A 429 turns passkeys off quietly for the minute. Watch the 429s on that route after a release; raising the rule costs only challenge rows.

## Security boundaries

The official Better Auth passkey plugin owns challenge generation, signed challenge cookies, single-use challenge consumption, signature verification, counters, and session creation. The plugin is pinned to `1.7.31`, like Better Auth, and uses the existing database-backed rate limiter.

`packages/auth/src/passkey.ts` additionally enforces:

- Exact expected origin and relying-party hostname, never an origin taken from the caller.
- Discoverable credentials and user verification. Since 1.7 the plugin requests and verifies user verification when it is `required`, at registration and at sign-in; both `afterVerification` callbacks still require the verified `userVerified` flag before persisting a key or creating a session.
- An authoritative database session for key management and listing, bypassing the five-minute cookie cache. Registration, deletion, and rename require a session created within the last ten minutes. The UI offers sign-out and reauthentication when that window expires.
- Bounded labels; credential ownership is checked by the plugin. Keys belong to users, not individual stores, just like other management sign-in methods.

Credential IDs have a unique, case-sensitive ASCII index. Only public keys and credential metadata are stored. Account deletion cascades to the user's passkeys. Private keys and biometric data never reach Louez.

When upgrading Better Auth, recheck both verification callbacks and the authentication-options hook against the installed plugin implementation.

## Validation

From `apps/web`, using Node 22 or later:

```sh
node --import tsx --test ../../packages/auth/src/passkey.test.ts \
  ../../packages/auth/src/rate-limit.test.ts \
  ../../packages/auth/src/last-login-method.test.ts \
  components/auth/util.passkey-ceremony.test.ts \
  components/auth/util.passkey-preferences.test.ts \
  "app/(auth)/login/_components/util.passkey-autofill.test.ts" \
  lib/utils/util.sign-in-method.test.ts
```

The server tests use isolated in-memory accounts and signed WebAuthn responses. They cover enrollment, authentication, origin/signature/challenge rejection, missing user verification, replay, expired challenges, stale/revoked sessions, ownership, and labels. The client tests cover one ceremony at a time, how an autofill result is shown or retried, the enrollment invitation's dismissal, and which sign-ins may write the last-used method cookie. They require no business database or email transport. Run the normal translation checks, `pnpm lint`, `pnpm type-check`, and production build as well.

## Related

- [Authentication and backend conventions](../from-scratch/04-backend.md)
- [Security review rules](../code-review/06-security.md)
- [Module ownership](module-ownership.md)
- [Better Auth passkey plugin](https://www.better-auth.com/docs/plugins/passkey)
- [WebAuthn specification](https://www.w3.org/TR/webauthn-3/)
