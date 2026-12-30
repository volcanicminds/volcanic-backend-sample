'use strict'

//
// Where the data lives (docs/CONFIGURATION_V5.md §1).
//
// Two declared blocks and no flag: `control` says where the platform's own data is, and
// **declaring `tenants` is what turns tenancy on**. Absent means single tenant, which is what
// this sample is.
//
// This sample runs on Postgres with pgvector, `pgvector/pgvector:pg18` in Docker (README).
// `engine: 'pglite'` puts Postgres inside the process, for development and tests; with a
// `tenants` block the framework refuses it in production, because one connection cannot
// isolate tenants under concurrency.
//
export default {
  name: 'general',
  options: {
    reset_external_id_on_login: false,

    // Registration is closed by default (`invite`): accounts are made by an administrator.
    // Here they are active at once, so a person the console created can sign in with a code sent to
    // the address (`email-otp`, config/authFlows.ts), which only a confirmed address receives.
    allow_admin_create_confirmed_users: true,
    scheduler: false,

    // The admin console reads `GET /admin/manifest`. On by default in this sample because the
    // sample is also what `volcanic-admin` is tried against; a real project turns it on only where
    // a console exists, and grants the `manifest` capability to the roles that operate it and to
    // nobody else, since the manifest lists every route and every role code.
    // `SAMPLE_MANIFEST=off` takes the console's surface away, `GET /admin/manifest` and
    // `GET /system/manifest`: a backend with no console is a supported shape.
    manifest: { enabled: process.env.SAMPLE_MANIFEST !== 'off' },

    control: {
      engine: 'postgres' as const,
      url: process.env.DATABASE_URL,
      // Explicit, never inferred: the schema a query lands in is not something to discover
      // from a connection's `search_path`.
      schema: process.env.DB_SCHEMA || 'public',
      pool: { max: Number(process.env.DB_POOL_MAX || 10) }
    },

    // `SAMPLE_TENANTS=header` makes this a multi-tenant deployment, one schema per tenant and the
    // tenant in `x-tenant-id`. Nothing else changes: the services already work on whichever
    // container the request resolved, because they are handed one. It is an environment switch
    // and not a commented block because the same sample is what `volcanic-admin` is tried
    // against, on a customer console and on the platform console.
    ...(process.env.SAMPLE_TENANTS === 'header'
      ? {
          tenants: {
            strategy: 'schema' as const,
            engine: 'postgres' as const,
            resolver: 'header' as const,
            headerKey: 'x-tenant-id'
          }
        }
      : {})
  }
}
