# Supabase backend

- **[`schema.sql`](schema.sql)** is the whole database: tables, grants, row-level security,
  triggers, sharing functions, the `item-images` bucket, realtime and the 30-day purge.
  Paste it into **Supabase → SQL Editor → Run**. It is idempotent and safe to re-run.
- **[`../docs/SQL.md`](../docs/SQL.md)** documents every table, policy, function and trigger,
  plus verification queries and troubleshooting.
- **[`../docs/DEPLOY.md`](../docs/DEPLOY.md)** walks through creating the project, auth
  settings and the first deploy.

```bash
# check the schema against a throwaway Postgres (needs Docker)
npm run test:sql          # host script, postgres:16-alpine
npm run test:sql:docker   # the same through Docker Compose
```

The schema ships with Nexli **1.0.0**. Apply schema changes before the app release that
depends on them — see [versioning the database](../docs/VERSIONING.md#versioning-the-database).
