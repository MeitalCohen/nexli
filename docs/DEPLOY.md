# Deploy Nexli for free — a step-by-step guide

Nexli is live at **<https://nexli-lists.netlify.app/>** (Netlify + Supabase). This checkout
is **v1.0.0**; after you deploy it, the footer and `/version.json` report that version.
This guide reproduces the setup from scratch and explains how to ship the next release.

You will set up two free services:

| Piece | Service | Free tier | What it does |
| --- | --- | --- | --- |
| Accounts, database, photos, sharing | [Supabase](https://supabase.com) | 2 projects, 500 MB database, 1 GB files, 50k monthly users | login, lists, realtime, image uploads |
| Website hosting | [Netlify](https://netlify.com) | static hosting + HTTPS + `*.netlify.app` address | serves the built React app |

Cloudflare Pages and Vercel work just as well — see [other hosts](#other-free-hosts). You do
**not** need a server, a credit card, or a paid domain. There is also a
[Docker image](DOCKER.md) for self-hosting.

**Time:** about 20–30 minutes the first time.

---

## How the pieces fit (and why auth is configured in Supabase)

Nexli is a **frontend-only** React app. It has no server of its own: the sign-in screen
collects an email and password and sends them to Supabase Auth. Supabase is the backend —
database, authentication, file storage and realtime in one project.

```text
Browser (React app)
  │  supabase.auth.signUp / signInWithPassword
  ▼
Supabase Auth          ← the settings you change in Step 3
  │  JWT
  ▼
Postgres (lists, items, RLS)   ← supabase/schema.sql
Storage (item-images)          ← bucket + policies from schema.sql
```

| Piece | Who owns it | Where it is configured |
| --- | --- | --- |
| Sign-in/sign-up UI, session handling | The app (`src/pages/AuthPage.tsx`, `src/state/AppContext.tsx`) | Code |
| Passwords, users, providers, email confirmation, "allow sign-ups" | Supabase Auth | Authentication in the dashboard |
| Lists, items, roles, share links | Postgres | `supabase/schema.sql` |
| Photos | Supabase Storage | Bucket + policies in `schema.sql` |

The SQL schema cannot turn authentication on: it creates *your* tables. Supabase Auth is a
separate managed service in the same project, and its policy lives in the dashboard (or the
Management API), not in your tables. When the app calls `signUp()`, the Auth service decides
whether sign-ups are allowed and whether the person gets a session immediately. That is why
Step 3 is a dashboard step.

You are not "enabling auth in the database"; you are telling the auth service that the app
may create accounts and that it should not wait for a confirmation email.

---

## Before you start

You need:

- **Node.js 20.19 or newer** — check with `node -v`.
- A **Supabase account** — [supabase.com/dashboard](https://supabase.com/dashboard).
- A **Netlify account** — [app.netlify.com/signup](https://app.netlify.com/signup).
  Cloudflare Pages, Vercel or Docker also work; see the options below.
- A **GitHub account** — only if you want automatic deploys on every push. You can
  deploy without GitHub (see [direct upload](#option-b--no-github-direct-upload)).
- The project folder on your machine, with dependencies installed:

  ```bash
  npm ci
  ```

> **Free-tier reality check:** Supabase pauses a free project after roughly one week
> without activity. The first visit after a pause wakes it up and may take a few
> seconds. There is a [keep-alive job](#keep-the-project-awake) below.

---

## The path at a glance

1. [Create the Supabase project](#step-1--create-the-supabase-project)
2. [Create the tables, rules and storage](#step-2--create-the-tables-rules-and-storage)
3. [Turn on email auth and turn off email confirmation](#step-3--turn-on-email-auth-and-turn-off-email-confirmation)
4. [Copy the URL and publishable key](#step-4--copy-the-url-and-publishable-key)
5. [Connect and test locally](#step-5--connect-and-test-locally)
6. [Deploy the static site](#step-6--deploy-the-static-site)
7. [Point Supabase at the live URL](#step-7--point-supabase-at-the-live-url)
8. [Verify the live login and sign-up](#step-8--verify-the-live-login-and-sign-up)

---

## Step 1 — Create the Supabase project

1. Open [supabase.com/dashboard](https://supabase.com/dashboard) and sign in.
2. Click **New project**.
3. Fill in:
   - **Name:** `nexli` (anything you like).
   - **Database password:** click **Generate a password** and save it in your
     password manager. You will not need it for day-to-day use, but you cannot see
     it again later.
   - **Region:** the one closest to you or your users.
   - **Plan:** Free.
4. Click **Create new project** and wait a minute or two while it provisions.

When the project dashboard opens, note the **project reference** in the URL:
`https://supabase.com/dashboard/project/<project-ref>`. Every project has its own
`https://<project-ref>.supabase.co` API address.

---

## Step 2 — Create the tables, rules and storage

The repository already contains everything the database needs in
[`supabase/schema.sql`](../supabase/schema.sql): tables, row-level security, the
sharing functions, the photo bucket, and realtime. Every table, policy, function and
trigger is documented in [**docs/SQL.md**](SQL.md), together with verification queries.

1. In the Supabase sidebar, open **SQL Editor**.
2. Click **New query**.
3. Open `supabase/schema.sql` in your editor, copy the **whole file**, and paste it
   into the query editor.
4. Click **Run** (or press `Cmd/Ctrl + Enter`).

You should see **"Success. No rows returned."** That is expected — the script creates
objects rather than returning data.

The script is safe to run again if something fails partway through. It creates:

- Tables: `lists`, `items`, `list_members`, `share_links`, `list_order`.
- Explicit table grants for `authenticated` and `service_role`. Newer Supabase projects no
  longer expose tables automatically; RLS still filters which rows each role can touch.
- Access rules so people only see lists they own or were invited to.
- `share_*` functions used by public share links.
- The public **`item-images`** storage bucket.
- A trigger that stamps the author of each list/item from the signed-in token.
- A nightly cleanup of items deleted more than 30 days ago (only if `pg_cron` is
  available; the app also enforces the 30-day window).

**Verify:** open **Table Editor** and confirm the five tables exist. Open **Storage**
and confirm the `item-images` bucket exists. Open **Database → Functions** and
confirm the `share_*` functions are listed. The complete checklist (14 policies, grants,
publication, scheduled purge) is in
[docs/SQL.md → Verifying an install](SQL.md#verifying-an-install).

> The bucket is created near the **bottom** of the SQL file. If the tables exist but the
> bucket does not, the editor probably ran only a selection, or the batch stopped before
> the end. Re-run the "Photos" block from `schema.sql`, or create the bucket manually
> (**Storage → New bucket**, name `item-images`, **Public bucket on**, 5 MB limit, MIME
> types `image/jpeg`, `image/png`, `image/webp`), then re-run the storage policies. See
> [If the `item-images` bucket is missing](#if-the-item-images-bucket-is-missing).

> If the SQL editor shows an error, stop and fix that error before continuing. The
> most common cause is running only part of the file. Select everything and run it
> again.

> **After running SQL:** grants and RLS policies apply immediately. New tables, columns
> and functions also need PostgREST's schema cache refreshed; `schema.sql` ends with
> `notify pgrst, 'reload schema';` for that. If you edit SQL by hand and the app reports
> *"Could not find the table … in the schema cache"*, run that statement, or use the
> dashboard's **Data API → Settings → Reload schema cache**. Refresh the browser tab to
> see new tables or columns in the dashboard.

---

## Step 3 — Turn on email auth and turn off email confirmation

Email/password sign-up is built into Supabase, but new hosted projects have **"Confirm
email" on by default**. That requires sending a confirmation email before the account
can sign in.

**You do not need to deploy Nexli first.** This is a setting on your Supabase project, not
in the database, and it applies to `localhost` too. Email authentication is enabled by
default on new projects — the important change is turning confirmation off.

Supabase's built-in mailer is **not a production mail service**:

- It only delivers to addresses that are members of your Supabase organization/team.
- It is limited to **2 messages per hour** on every plan.

So if you leave confirmation on without configuring your own SMTP server, ordinary
visitors who sign up will get **"Email address not authorized"** and cannot finish
signing up.

For a free personal app, the simplest working configuration is:

1. In Supabase, open **Authentication** in the sidebar. It usually lands on **Users** —
   that is only the user list, not the settings.
2. Open the **Sign In / Providers** sub-page (the label may be **Providers**). If the
   sidebar does not show it, go directly to
   `https://supabase.com/dashboard/project/<PROJECT_REF>/auth/providers`, replacing
   `<PROJECT_REF>` with the ref from your dashboard URL.
3. On that page, find the **User Signups** / **General** section and make sure
   **Allow new users to sign up** is **on**. If it is off, new accounts are rejected even
   when the Email provider is enabled.
4. Scroll to the **Email** provider and open it.
5. Make sure **Enable email provider** is on.
6. Turn **Confirm email** **off** (older dashboards label it *Enable email
   confirmations*).
7. Leave the minimum password length at **6** — the app enforces the same minimum.
8. Click **Save**.

Now **Create account** signs the person in immediately, with no email involved.

> **Trade-off:** with confirmation off, anyone can sign up with any email address
> they type. For a personal/family app that is usually fine. If Nexli will be public
> and you need verified addresses, see
> [Want email confirmation and password reset?](#want-email-confirmation-and-password-reset)
> — you will need a free SMTP provider such as Resend or Brevo.

**Verify:** the Sign In / Providers page shows **Allow new users to sign up** on, the
**Email** provider enabled, and **Confirm email** disabled.

---

## Step 4 — Copy the URL and publishable key

1. In the Supabase project, click **Connect** at the top of the dashboard (or open
   **Project Settings → API Keys**).

   > If the Connect dialog asks **"How do you want to use Supabase?"**, choose
   > **Framework** (then **React** / **Vite** if it asks for one). That path shows the
   > Project URL and the public publishable key.
   >
   > Do **not** choose **Direct connection** or **ORM**: those show a Postgres
   > connection string, which belongs in a server and must never go into a browser app.
   > **Server** shows the secret key, which is also off-limits here.

2. Copy:
   - **Project URL** — looks like `https://abcdefghijklmnop.supabase.co`.
   - **Publishable key** — looks like `sb_publishable_...` (new projects), or the
     legacy **anon** key, a long value starting with `eyJ...` if your project still
     uses the old keys.

   If the Connect dialog is confusing, close it and open **Project Settings → API Keys**
   instead. The values are shown there too.

Both the publishable key and the legacy anon key are **public** keys. They are meant
to be shipped in the browser; row-level security is what protects the data.

> **Never** put the **secret key** (`sb_secret_...`) or the legacy **`service_role`**
> key in this app. It bypasses all access rules.

3. Create your local env file from the template:

   ```bash
   cp .env.example .env.local
   ```

4. Edit `.env.local` and fill in both values:

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
   VITE_SUPABASE_ANON_KEY=sb_publishable_YOUR_KEY
   ```

   The variable is named `..._ANON_KEY` for historical reasons. Paste the
   **publishable** key there — it works exactly the same. Legacy anon keys also work.

5. `.env.local` is already git-ignored, so it will never be committed.

**How Vite uses these values:** variables starting with `VITE_` are **inlined into the
JavaScript bundle at build time**. They are not read at runtime. That means:

- Restart `npm run dev` after changing them.
- A host building from Git needs the same two variables in its build settings.
- Changing an env var on the host requires a **rebuild/redeploy**, not just a page
  refresh.

---

## Step 5 — Connect and test locally

Start the dev server:

```bash
npm run dev
```

Open [http://localhost:5180](http://localhost:5180).

**What you should see:** the Nexli sign-in screen, not the demo home page.

![The sign-in screen](auth.png)

1. Click **Create an account**.
2. Enter your name, email, and a password of at least 6 characters.
3. Click **Create account** — you should land on the empty home page, signed in.

Then check the round trip:

4. Create a list, add an item, and upload a photo.
5. Open the avatar menu and **Sign out**.
6. Sign back in with the same email and password. Your list should still be there.
7. Open Supabase → **Authentication → Users** and confirm the new user exists.

If you still see the demo home page with seeded lists and no sign-in screen, the app
did not pick up the env values. Stop the dev server, check `.env.local` for typos,
restart, and hard-refresh the browser.

---

## Step 6 — Deploy the static site

Nexli is a static single-page app. `npm run build` typechecks and produces `dist/`.
Hash routing (`#/list/...`) means it works on any static host without rewrite rules. The
live site at <https://nexli-lists.netlify.app/> uses **Option A**; pick whichever fits.

### Option A — Netlify from Git (how the live site is deployed)

Every push to `main` then rebuilds and redeploys automatically, with the env vars stored in
Netlify.

1. **Push the project to GitHub.** The checkout is already a clean, tagged git repository
   (`main` at `v1.0.0`):

   ```bash
   git remote add origin git@github.com:YOUR-USERNAME/nexli.git
   git push -u origin main --follow-tags
   ```

   Or, with the GitHub CLI: `gh repo create nexli --private --source=. --remote=origin --push`.
   `.env.local` is git-ignored and is never pushed.

2. In Netlify, go to **Add new site → Import an existing project → GitHub**, pick the repo
   and the `main` branch.
3. Build settings (also declared in [`netlify.toml`](../netlify.toml)):
   - **Framework preset:** Vite
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - **Root directory:** leave blank
4. Add build environment variables (Production **and** Preview):

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | your project URL |
   | `VITE_SUPABASE_ANON_KEY` | your publishable/anon key |
   | `NODE_VERSION` | `22` |

   Marking the two `VITE_` values as "secret" is optional; they end up in the public
   bundle either way.
5. Click **Deploy site**. When it finishes, copy the URL — usually
   `https://<name>.netlify.app`.
6. Confirm the version that went live:

   ```bash
   curl -s https://<name>.netlify.app/version.json
   # { "name": "nexli", "version": "1.0.0", "commit": "...", "builtAt": "..." }
   ```

> The Git build will **not** read your local `.env.local` (it is git-ignored). The
> dashboard variables are what matter there.

> **Private by default:** on Netlify's credit-based Free plan, new projects can start
> **private**. Visitors then see a Netlify login page and the site returns HTTP 401.
> Open **Project configuration → General → Visitor access → Project visibility**, choose
> **Public**, and apply it to **productions and previews** — "previews only" leaves the
> production URL private. Save, or click **Make public** on the project overview. The
> `*.netlify.app` URL is still the real URL — it just needs to be public.

### Option B — no GitHub: direct upload

This builds on your machine and uploads the static files.

**Netlify drop** — run `npm run build` with `.env.local` filled in, then drag the `dist`
folder into [app.netlify.com/drop](https://app.netlify.com/drop). Adding env vars after the
upload does **not** rebuild the files.

**Netlify CLI** —

```bash
npm run build
npx netlify-cli deploy --prod --dir=dist
```

**Cloudflare Pages, without Git** —

```bash
npx wrangler login
npx wrangler pages project create nexli --production-branch main
npm run build
npx wrangler pages deploy dist --project-name nexli
```

The Supabase values were baked into `dist` during `npm run build`, so `.env.local` must be
correct **before** the build. To change them later, edit `.env.local`, rebuild, and redeploy.

### Option C — Cloudflare Pages from Git

1. Push the repository to GitHub (as in Option A).
2. Cloudflare **Workers & Pages → Create application → Pages → Connect to Git**.
3. Build command `npm run build`, output directory `dist`, framework preset Vite.
4. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `NODE_VERSION=22` (Production and
   Preview), then deploy.
5. Set Supabase **Site URL** to the resulting `https://<name>.pages.dev` URL in Step 7.

### Option D — Vercel

1. [vercel.com/new](https://vercel.com/new) → import the repository.
2. Vercel detects Vite. Keep **Build Command** `npm run build` and **Output
   Directory** `dist`.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in **Settings → Environment
   Variables** for Production and Preview.
4. Deploy. Vercel gives you a `*.vercel.app` URL.

### Option E — Docker (self-hosted)

The image builds the same app and serves it through nginx with a health check, SPA
fallback, cache headers and CSP:

```bash
VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... docker compose up -d --build
curl -s http://localhost:8080/version.json
```

See [docs/DOCKER.md](DOCKER.md) for build args, Compose profiles, registry push and the
smoke test.

### Other free hosts

| Host | Notes |
| --- | --- |
| GitHub Pages | Works with hash routing, but a project page (`/nexli/`) needs `base: '/nexli/'` in `vite.config.ts`, plus a GitHub Actions workflow that builds with `VITE_*` repository secrets. More moving parts than the options above. |
| Render / Railway static sites | Free/limited tiers; same `npm run build` + `dist` recipe. |
| Fly.io / Railway / a VPS | Run the [Docker image](DOCKER.md); point the health check at `/healthz`. |

Whatever the host, the recipe is the same: **build with the two `VITE_` values present,
publish `dist`** — and check `/version.json` afterwards.

### Continuous checks

The repository ships CI in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml). On
every push to `main` and every pull request it runs the version check, typecheck, unit
tests, build, SQL tests, Docker smoke test and the browser walkthrough. A `v*` tag runs
[`.github/workflows/release.yml`](../.github/workflows/release.yml) and publishes the
release — see [docs/VERSIONING.md](VERSIONING.md).

---

## Step 7 — Point Supabase at the live URL

Supabase must know which site is allowed to send people back after email links.
Email/password sign-in still works without this, but confirmation and password-reset
links will fail or land on the wrong page.

1. In Supabase, open **Authentication → URL Configuration**.
2. Set **Site URL** to your deployed URL. The live site uses:

   ```text
   https://nexli-lists.netlify.app
   ```

   For your own deploy, use your host's URL (`https://<name>.netlify.app`,
   `https://<name>.pages.dev` or `https://<name>.vercel.app`).

3. Under **Redirect URLs**, add both:

   ```text
   https://<your-site>/**
   http://localhost:5180/**
   ```

   The `**` wildcard allows any path on that origin. Keep a localhost entry so
   email links keep working during development. If you test them **before** deploying,
   temporarily set **Site URL** to `http://localhost:5180`, then change it to the live
   URL afterwards.
4. Click **Save**.

If you later add a custom domain (for example `https://nexli.example.com`), set it as
the **Site URL**, add `https://nexli.example.com/**` to the redirect list, and keep
the old host URL until you have tested the new one.

---

## Step 8 — Verify the live login and sign-up

Open the deployed URL in a **private/incognito window** so no local session is
reused. Walk through this checklist:

- [ ] The sign-in screen appears (not demo mode).
- [ ] The footer shows the expected version, and `/version.json` matches it.
- [ ] **Create an account** with name, email and password lands on the home page,
      signed in.
- [ ] Create a list, add an item, tick it as bought.
- [ ] Add a photo from a file — it uploads and displays.
- [ ] Open an item → **Find a picture** — six candidates appear, and one can be attached.
- [ ] Flip the list to the picture view with the two icons beside the sort button.
- [ ] Refresh the page — you are still signed in.
- [ ] **Sign out** → sign in again with the same credentials.
- [ ] Open a second browser/device, sign in, and see the same lists.
- [ ] Supabase → **Authentication → Users** shows the account.
- [ ] Supabase → **Table Editor → lists** shows the new list.
- [ ] **Share** a list: create a link, open it in another private window.
- [ ] Invite someone by email as **Can view**, have them sign up with that exact address,
      and confirm they see the list but cannot add an item.
- [ ] Change their permission to **Can edit** from the owner account — after a refresh they
      can add items. Remove them — the list disappears from their account.

```bash
curl -s https://<your-site>/version.json
```

The first sign-in is also a good time to check the mobile layout.

---

## Optional upgrades

### Google sign-in

Not enabled in the app. The sign-in screen is email + password only, so there is no
Google/Facebook button to click. Everything below only matters if you first add the
buttons back to `src/pages/AuthPage.tsx`; enabling a provider in Supabase on its own
changes nothing in the UI.

1. [Google Cloud Console](https://console.cloud.google.com/) → create/select a
   project → **APIs & Services → OAuth consent screen**. While testing, add yourself
   as a test user; publish the app when you go public.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID → Web
   application.**
3. **Authorized redirect URI:**

   ```text
   https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback
   ```

4. Copy the **Client ID** and **Client secret**.
5. Supabase → **Authentication → Sign In / Providers → Google**: enable it, paste
   both values, and save.
6. Make sure the app's URLs are in **Authentication → URL Configuration** (Step 7).

Once the buttons are back in `AuthPage.tsx`, Google appears automatically when the
provider is enabled. Facebook is the same flow in
[Meta for Developers](https://developers.facebook.com/), with the same Supabase callback
URL; Facebook may require a privacy-policy URL and App Review for the `email` permission.

### Custom domain

The `*.netlify.app` address is free and fine to start. A custom domain is the only part
that costs money (the domain registration itself):

1. Netlify → your project → **Domain management → Add a domain** (or
   **Custom domains → Set up a custom domain**).
2. Add the domain and follow the DNS instructions (automatic if the domain is on
   Netlify DNS).
3. Add the domain to Supabase **Site URL** and **Redirect URLs** (Step 7).
4. HTTPS is issued automatically.

### Keep the project awake

Free Supabase projects pause after about a week of inactivity. A weekly ping keeps it
warm, and the repository already includes it as
[`.github/workflows/keep-supabase-awake.yml`](../.github/workflows/keep-supabase-awake.yml):
it runs every Monday, warns and exits if the secrets are missing, and otherwise calls
`$SUPABASE_URL/rest/v1/` with the publishable key.

Add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` under the repository's **Settings →
Secrets and variables → Actions**. A successful request counts as activity. If the
project is already paused, restore it from the Supabase dashboard first.

No GitHub? Use a free cron service such as [cron-job.org](https://cron-job.org) to
request the same URL weekly.

### Want email confirmation and password reset?

Then you need real email delivery:

1. Create a free SMTP account — [Resend](https://resend.com), [Brevo](https://brevo.com)
   and [SendGrid](https://sendgrid.com) all have free tiers.
2. Supabase → **Authentication → Emails → SMTP Settings**: enable custom SMTP and
   fill in host, port, username, password and a From address.
3. Turn **Confirm email** back on in the Email provider settings.
4. Add your deployed URL to **Authentication → URL Configuration** (Step 7).

Nexli has no "Forgot password" screen yet, so password resets currently have to be
started from Supabase → **Authentication → Users** (or you can add the flow later).
With confirmation off, no email is sent at all — which is why the free setup is so
simple.

### Public-app hardening

If Nexli will be open to strangers rather than family/friends:

- Keep **Confirm email** on with custom SMTP, or enable **CAPTCHA** in Supabase Auth.
- Consider disabling open sign-ups and inviting people from **Authentication →
  Users**.
- Watch Supabase → **Reports / Auth** for unusual sign-up spikes.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Deployed site still shows demo mode (no sign-in) | `VITE_*` values missing at **build** time | Add them to the host's build env, then redeploy. Locally, restart `npm run dev`. |
| Sign-up says **"Email address not authorized"** | Confirm email is on, and the built-in mailer only sends to team addresses | Turn **Confirm email** off (Step 3), or configure custom SMTP. |
| Sign-in says **"Email not confirmed"** | The account was created while confirmation was on | Turn confirmation off and sign in; or confirm via email; or delete the user in Supabase and sign up again. |
| **"Invalid API key"** | Wrong key pasted (secret key, truncated key, or old project) | Re-copy the publishable/anon key and rebuild. |
| **"Failed to fetch"** / requests hang | Wrong project URL, project paused, or offline | Check the URL; open the Supabase dashboard to wake a paused project. |
| Sign-up says **"User already registered"** | That email already has an account | Use **Sign in**, or delete the user in Supabase if it was a test. |
| Google/Facebook: **`redirect_uri_mismatch`** | Google/Meta callback does not exactly match | Authorized redirect URI must be `https://<ref>.supabase.co/auth/v1/callback`. |
| OAuth returns to `localhost:3000` or a blank page | Supabase **Site URL** / redirect allowlist is stale | Set Site URL to the live URL and add `https://your-site/**` + `http://localhost:5180/**`. |
| Refreshing a page gives a 404 | A host serving a non-hash path, or opening `dist/index.html` via `file://` | Use the host URL; hash routing keeps real paths at `/`. Netlify already has a fallback in `netlify.toml`. |
| **"permission denied for table lists"** (or another table) | The table has no `grant` for the `authenticated` role. Newer Supabase projects do not expose new tables automatically. | Run the grant block below, then retry. |
| **"new row violates row-level security policy for table lists"** | RLS is enabled, but the `lists_insert` policy is missing or does not match the row's `owner_id`. Usually the SQL ran only partially. | Re-run the full schema, or recreate the `lists_insert` policy below. |
| Tables exist but the `item-images` bucket is missing | The SQL ran only partially, or the storage block failed | Check with the query below, then re-run the Photos block or create the bucket manually. |
| Netlify URL shows a Netlify login page or HTTP 401 | The Netlify project is **private** (new projects can default to private) | **Project configuration → General → Visitor access → Project visibility → Public**, then save. |
| **"Invite by email" sends no message, or the invitee cannot see the list** | The invite only grants access. Nexli does not send outgoing email, and the invitee must sign in with that exact address. | Add the address under **Share → Invite people**, then use the **Email**/**WhatsApp** buttons under the share link, or ask them to sign in with it and refresh. |
| An emailed share link says it was already used | Cloud links are one-time, and a mail provider's link scanner can open them first | Create a new link and send it via WhatsApp or copy it, or have the invitee sign in instead of using the link. |
| Photo upload fails | Storage bucket/policies missing, or not signed in | Re-run `supabase/schema.sql`; confirm the `item-images` bucket exists. |
| **Find a picture** spins, or says nothing matched | The browser could not reach the three picture APIs: a CSP that omits them, an offline network, a blocked domain, or the anonymous rate limit | Check the browser console for a CSP `Refused to connect` message, allow the three hosts from [Picture lookups](#picture-lookups), and retry later. For a name that is too generic or too specific, try a clearer one or paste a link. |
| Two people don't see each other's changes live | Realtime publication missing | Re-run the schema; check **Database → Publications** includes `items`. |
| `npm run dev` fails with **"Found another Vite dev process for this project"** | An older server for this project is still running; Vite 8 allows one dev server per project | Stop the old server (Ctrl+C in its terminal, or kill the PID shown in the message), then rerun `npm run dev`. |
| Build fails on the host with an old Node | Host defaults to an older Node | Set `NODE_VERSION=22` (Cloudflare/Netlify) and keep `engines` in `package.json`. |
| Changes don't appear after editing env vars | Static values are baked into the bundle | Rebuild and redeploy; a refresh alone will not change them. |
| Supabase project paused | Free projects pause after ~1 week idle | Restore it in the dashboard; the keep-alive workflow is already included. |
| `/version.json` returns 404 or an old version | The deploy did not pick up a build that writes it (very old bundle), or a CDN/browser cached it | Confirm `npm run build` produced `dist/version.json`, redeploy, and request it with `curl -s .../version.json` (the header is `no-store`) |
| `npm run version:check` fails | `package.json`, `VERSION`, the lockfile and CHANGELOG disagree, or a tag does not match | Use `npm run release -- patch` (or `minor`/`major`) instead of editing numbers by hand; see [VERSIONING.md](VERSIONING.md) |
| Docker container is unhealthy | Wrong port mapping, nginx failed to start, or the build did not finish | `docker logs <container>` and `docker inspect --format '{{.State.Health.Status}}' <container>`; the probe is `GET /healthz` on 8080 |
| `docker compose up` serves demo mode | The `VITE_*` values were not set at **build** time | Rebuild with the values in the environment: `VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... docker compose up -d --build` |

### If a table says `permission denied`

Postgres has two separate layers:

1. **Grants** decide whether the `authenticated` role can reach a table at all.
2. **RLS policies** decide which rows that role can read or change.

A missing grant produces `permission denied for table …` (SQLSTATE `42501`) before RLS is
even evaluated. Supabase used to grant table access automatically; newer projects require
explicit grants. `supabase/schema.sql` now includes them. If your database was set up with an
older copy of the file, run this once in the **SQL Editor**:

```sql
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on table
  public.lists,
  public.items,
  public.list_members,
  public.list_order,
  public.share_links
to authenticated, service_role;

grant execute on function
  public.list_role(uuid),
  public.can_read(uuid),
  public.can_edit(uuid),
  public.owns_list(uuid)
to authenticated, service_role;
```

`anon` intentionally gets no table access: public share links use the `share_*` functions.
Check the result with:

```sql
select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'lists'
  and grantee in ('anon', 'authenticated', 'service_role')
order by grantee, privilege_type;
```

You should see `DELETE, INSERT, SELECT, UPDATE` for `authenticated` and `service_role`, and
nothing for `anon`. Retry creating a list afterwards.

### If an insert violates row-level security

`new row violates row-level security policy for table "lists"` means the grant is fine, but
RLS rejected the row. There are two common causes.

**1. The SELECT policy re-check during `INSERT ... RETURNING`.** Nexli inserts the list and
asks for the new row back. PostgreSQL then applies the `lists_select` policy to that row.
`can_read()` is a `STABLE` function, and a stable function cannot see a row that is still
being inserted, so the returned row is rejected even though `lists_insert` passed. The
schema avoids this by checking the owner directly:

```sql
drop policy if exists lists_select on public.lists;
create policy lists_select on public.lists
  for select to authenticated
  using (owner_id = auth.uid() or public.can_read(id));
```

**2. The policy block never ran.** List the policies that actually exist:

```sql
select tablename, policyname, permissive, roles, cmd, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;
```

A complete install has **14 policies**: four each on `lists`, `items` and `list_members`,
one on `list_order`, and one on `share_links`. If any are missing, paste the **whole** of
`supabase/schema.sql` into the SQL Editor and run it again (it is idempotent).

To repair only the insert policy:

```sql
drop policy if exists lists_insert on public.lists;
create policy lists_insert on public.lists
  for insert to authenticated
  with check (owner_id = auth.uid());
```

If both are correct and it still fails, the request is probably not carrying the signed-in
user's token. Sign out and back in, then check the failing `lists` request in the browser:
**Developer Tools → Network → lists → Headers**. There should be an
`Authorization: Bearer …` header, and the request body's `owner_id` should match the JWT's
`sub` claim. No `Authorization` header means the session was not attached.

### If the `item-images` bucket is missing

The bucket is created at the very end of `supabase/schema.sql`. Tables appearing while the
bucket does not usually means the editor executed only part of the file, or the storage
block failed.

1. Check the database directly. In **SQL Editor**, run:

   ```sql
   select id, name, public, file_size_limit, allowed_mime_types
   from storage.buckets
   where id = 'item-images';
   ```

2. If it returns **0 rows**, re-run the "Photos" section of `supabase/schema.sql` (from
   `insert into storage.buckets` through the four `create policy` statements).
3. If SQL keeps failing, create it in the dashboard instead: **Storage → New bucket**,
   name `item-images`, **Public bucket on**, file size limit **5 MB**, allowed MIME types
   `image/jpeg`, `image/png`, `image/webp`. Then run the four storage policies from the
   schema.
4. Verify the policies exist:

   ```sql
   select policyname, cmd
   from pg_policies
   where schemaname = 'storage'
     and tablename = 'objects'
     and policyname like 'item images%'
   order by policyname;
   ```

   You should see four rows (select, insert, update, delete).

5. Open **Storage → Buckets** and refresh the page. The bucket should now be listed.

---

## Free-tier limits to keep in mind

| Limit | Free plan | What it means for Nexli |
| --- | --- | --- |
| Supabase projects | 2 active | Enough for production + a test project. |
| Database | 500 MB | Tens of thousands of list items. |
| File storage | 1 GB | Nexli shrinks photos to about 720 px / ~120 KB, so roughly 8–10k photos. |
| Monthly active users | 50,000 | Far beyond a personal app. |
| Egress | 5 GB/month | Fine for normal use; images are the main traffic. |
| Idle pause | ~1 week | Add the keep-alive ping. |
| Backups | None on Free | Export important data, or upgrade if it becomes critical. |

Hosting on Cloudflare Pages / Netlify / Vercel is free for this traffic level. Free
tiers change; check the host and Supabase pricing pages before relying on a number.

## Picture lookups

*Find a picture*, and the per-list **Auto pictures** switch, ask three public APIs for
pictures: Open Library, Wikimedia Commons and Openverse. The browser calls them directly —
no key, no account, no cost, and nothing proxied through your host, so there is nothing to
configure in Supabase for it.

- **Keep the CSP hosts.** The production policies in `netlify.toml` and
  `docker/nginx.conf` list all three in `connect-src`. If you serve the build from your own
  proxy, CDN or web server with a hand-written CSP, add
  `https://openlibrary.org`, `https://commons.wikimedia.org` and
  `https://api.openverse.org` — otherwise every lookup is blocked and the strip stays empty.
- **Anonymous rate limits.** Openverse allows roughly 100 requests per minute and 1,000 per
  day per IP; a list stays well under that. Answers are cached in the browser for a week.
- **Only the item's name is sent.** Not the list, the note, the account or the other items.

---

## Security notes

- **Publishable/anon keys are public by design.** They are shipped in the JavaScript
  bundle. Never put the **secret**/`service_role` key there.
- **Row-level security is the real lock.** `supabase/schema.sql` enables it on every
  table, so one user cannot read another user's lists even with the public key.
- **`VITE_` variables are not secret.** Anything prefixed with `VITE_` is inlined into
  the bundle at build time. Do not add secrets to `.env.local`.
- **Author stamps come from the token**, not the client, via database triggers, so a
  user cannot claim to have created someone else's list or item.
- **Public share links are tokens**, validated by `SECURITY DEFINER` functions. Turning
  sharing off deletes the row and revokes access immediately.
- **Turning email confirmation off** means addresses are unverified. That is a
  convenience/security trade-off; use custom SMTP + confirmation for a public app.
- If a key ever leaks, rotate it in Supabase → **Project Settings → API Keys** and
  redeploy with the new value.

The access model, every policy and the `SECURITY DEFINER` rules are documented in
[docs/SQL.md](SQL.md#security-notes).

---

## Updating the deployment later

| Change | What to do |
| --- | --- |
| Code change | Commit, then `npm run release -- patch` (or minor/major) and `git push --follow-tags`. The Git-connected host rebuilds; CI checks the tag. See [VERSIONING.md](VERSIONING.md). |
| Env var change | Update it in the host's build settings, then trigger a **new build**. Vite values are baked in; a restart is not enough. |
| Schema change | Apply the updated `supabase/schema.sql` **before** the frontend release, then run the checks in [SQL.md](SQL.md#verifying-an-install). It is re-runnable. |
| Docker deployment | Rebuild the image and restart the container: `docker compose up -d --build`, then `curl .../version.json`. |
| Custom domain added | Add it to Supabase **Site URL** and **Redirect URLs**. |
| Supabase project moved/recreated | Update `VITE_SUPABASE_URL` + key, rebuild, redeploy. Old data does not move automatically. |
| Rolling back a release | Redeploy the previous commit/tag in Netlify (or the previous image tag), and re-apply an older schema only if it is backwards compatible. |

Confirm every deploy:

```bash
curl -s https://<your-site>/version.json
```

---

## Quick reference

```bash
# local development with Supabase (after .env.local is filled in)
npm run dev                 # http://localhost:5180

# checks
npm run verify              # version + typecheck + unit tests + build
npm test                    # Vitest unit tests
npm run test:sql            # Postgres schema/RLS tests (Docker)
npm run test:sql:docker     # the same through Docker Compose
npm run test:ui             # headless Chrome walkthrough
npm run test:docker         # build the image and smoke-test it

# production build (values baked in from .env.local or the shell)
npm run build               # typecheck + dist/ (including version.json)

# preview the production build locally
npm run preview             # http://localhost:4173

# release (updates package.json, VERSION, lockfile, CHANGELOG; commits and tags)
npm run release -- patch
git push --follow-tags

# deploy the built folder to Netlify / Cloudflare Pages
npx netlify-cli deploy --prod --dir=dist
npx wrangler pages deploy dist --project-name nexli

# or run the container
docker compose up -d --build
```

Useful Supabase pages:

- **SQL Editor** — run `supabase/schema.sql`.
- **Authentication → Sign In / Providers** — Email (Confirm email off). Google and
  Facebook can stay off; the app does not show social buttons.
- **Authentication → URL Configuration** — Site URL and redirect allowlist.
- **Authentication → Users** — see and manage accounts.
- **Project Settings → API Keys** — project URL and publishable key.
- **Storage** — the `item-images` bucket.
- **Table Editor** — inspect `lists`, `items`, etc.

Further reading:

- [Supabase API keys (publishable vs secret)](https://supabase.com/docs/guides/getting-started/api-keys)
- [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
- [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
- [Supabase pricing / free plan](https://supabase.com/pricing)
- [Cloudflare Pages](https://developers.cloudflare.com/pages/)
- [Netlify environment variables](https://docs.netlify.com/build/environment-variables/overview/)
- [Nexli SQL reference](SQL.md) · [Docker](DOCKER.md) · [Versioning](VERSIONING.md)
- [Vite environment variables](https://vite.dev/guide/env-and-mode)
