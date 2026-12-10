# Security policy

## Supported versions

Nexli is a static frontend plus a documented Supabase schema. Security fixes are made on
the latest **1.x** release line.

| Version | Supported |
| --- | --- |
| 1.0.x | ✅ |
| < 1.0 | ❌ (untagged development history) |

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Use the repository's **Security → Report a vulnerability** (GitHub private security
advisory). If that is unavailable, contact the repository owner privately. Include:

- what is affected (app, SQL/RLS, sharing, storage, deployment);
- the steps to reproduce, and what an attacker gains;
- the version or commit you tested (`/version.json` reports it).

You can expect an acknowledgement within a few days. Please give time for a fix before
disclosing publicly.

## What is in scope

- Row-level security or `SECURITY DEFINER` functions allowing access to another person's
  lists, items, members or share sessions.
- Share-link flow issues (redeeming a spent link, keeping a revoked session alive,
  escalating a viewer to editor).
- Storage policies allowing uploads or deletes outside a user's own folder.
- Client-side issues that leak another user's data or a secret.
- Supply-chain problems in the dependencies.

## What is not in scope

- **Email confirmation is intentionally off** in the documented free setup, so any address
  can be registered. That is a documented trade-off, not a vulnerability. See
  [docs/DEPLOY.md](docs/DEPLOY.md#public-app-hardening) to harden a public deployment.
- **Inviting by email sends no message.** Access is granted; delivery is manual.
- Reports about the public Supabase publishable/anon key being visible in the bundle. It
  is meant to be public; RLS is the lock.
- Denial of service from the free-tier hosts or Supabase, or their rate limits.

## Keeping a deployment safe

- Only the **publishable**/anon key belongs in `VITE_SUPABASE_ANON_KEY`. Never the
  secret/`service_role` key.
- Keep `supabase/schema.sql` applied in full; it is the source of the RLS rules. Run
  `npm run test:sql` after changes.
- Rotate keys from **Supabase → Project Settings → API Keys** if one leaks, then rebuild
  and redeploy (Vite inlines them).
- Review **Authentication → Users** and **Reports** for unexpected sign-ups if the app is
  open to the public; consider CAPTCHA or closing sign-ups.
- See [docs/SQL.md](docs/SQL.md#security-notes) for the access model.
