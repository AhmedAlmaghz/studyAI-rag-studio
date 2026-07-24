# Auth & Identity

> Edge-safe access gate for the studio. When `ADMIN_PASSWORD` is unset the
> studio is open (local/sandbox). When set, the middleware redirects every
> non-public route to `/login?next=…`.

## Folder layout

```
src/features/auth/
├── core/
│   ├── auth.interface.ts   # IAuthService contract
│   └── types.ts            # LoginResult, LogoutResult, SESSION_COOKIE
├── domain/
│   ├── session.ts          # Web-Crypto helpers (edge-safe)
│   └── auth.service.ts     # AuthService — wraps session.ts + cookies()
├── api/
│   └── auth.actions.ts     # loginAction, logoutAction (server actions)
├── ui/
│   └── login-page.tsx      # /login page
├── manifest.ts             # FeatureManifest + DI registration
└── README.md
```

## Why the helpers are edge-safe

`src/middleware.ts` runs on the **edge runtime**, which means it must not
import anything that pulls in the Node `crypto` module or `fs`. The
session helpers therefore use the **Web Crypto API** (`crypto.subtle.digest`)
exposed as a global. The same code is then reused by the auth server
actions on the Node runtime, with no behavioural difference.

## How the gate works

1. The user opens any non-public route.
2. The middleware checks the `studio_auth` cookie. If valid → `next()`.
3. If missing or wrong → redirect to `/login?next=<original-path>`.
4. The login page posts `username` + `password` to `loginAction`.
5. `loginAction` checks `ADMIN_USERNAME` / `ADMIN_PASSWORD` env vars,
   builds a session token (SHA-256 of `studio-session::<password>`), and
   sets the cookie for 7 days.
6. `logoutAction` clears the cookie.

## Backwards compatibility

The original code paths still work:

- `@/shared/auth/auth` → re-exports from `@/features/auth/domain/session`
- `@/lib/auth` → re-exports from `@/shared/auth/auth` (now a one-line
  pass-through to the feature)
- `@/app/actions` → re-exports `loginAction` and `logoutAction` from
  `@/features/auth/api/auth.actions`
- `@/app/login/page` → re-exports `LoginPage` from
  `@/features/auth/ui/login-page`

New code should import directly from `@/features/auth/...`.

## Configuration

| Env var          | Default | Purpose                                     |
| ---------------- | ------- | ------------------------------------------- |
| `ADMIN_USERNAME` | `admin` | Username accepted by `loginAction`          |
| `ADMIN_PASSWORD` | _unset_ | When unset, auth is disabled (open studio). |
