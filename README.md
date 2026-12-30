# volcanic-backend-sample

Executable documentation for `@volcanicminds/backend` **v5**. Everything here is a working
answer to a question the migration guide raises: where the tables go, how a service reaches
the right container, what a controller is handed, how the schema is applied.

## What changed from v4, in one screen

| | v4 | v5 |
|---|---|---|
| Data layer | `@volcanicminds/backend/typeorm`, TypeORM entities with decorators | `@volcanicminds/backend/db`, Drizzle tables in `src/tables/` |
| Engine | embedded PGlite by default | **Postgres** here. PGlite is opt-in (`control.engine: 'pglite'`, Postgres inside the process for development and tests) and refused in production with a `tenants` block: one connection cannot isolate tenants under concurrency |
| Schema | `synchronize: true` at boot | committed SQL under `migrations/`, applied by `npm run db:migrate` |
| The container | `req.db`, with a global connection to fall back on | `req.tenant ?? req.control`, and nothing to fall back on |
| Extra user fields | three columns bolted onto the framework's `User` entity | a `user_profile` table of this project's own |
| Bootstrap | `startDatabase(config)` then `start({ userManager })` | `preload()`, `startDataLayer()`, `startServer({ ...layer, mfaManager, challengeDeliveryManager })`, in that order |
| Login | `POST /auth/login`, then `/auth/mfa/verify` with a temporary token | a flow: `POST /auth/flow/start`, then `/auth/flow/step` while a stage is owed |

The full list of breaks, with the reasoning, is in
[`docs/MIGRATION_V4_V5.md`](../volcanic-backend/docs/MIGRATION_V4_V5.md).

## Running it

Node 26, a Postgres 18 with pgvector in Docker, and the framework and the tools checked out and built
next to this folder, because `package.json` takes them from there:

```bash
(cd ../volcanic-backend && npm ci && npm run build)
(cd ../volcanic-tools && npm ci && npm run build)

docker run -d --name sample-pg \
  -e POSTGRES_USER=sample -e POSTGRES_PASSWORD=sample -e POSTGRES_DB=sample \
  -p 127.0.0.1:5432:5432 pgvector/pgvector:pg18

cp .env.example .env # every variable, with the ones a deployment has to set
npm ci
npm run db:migrate   # applies the framework's migrations, then this project's
npm run dev          # or npm start
```

`npm run db:migrate` is the **deploy step**: it applies committed SQL in order, and one run waits for
another. `index.ts` does the same at the start, so that a clean machine gives a working instance.

The first boot seeds the founder from `ADMIN_EMAIL` and `ADMIN_PASSWORD`, and reads those
variables at no other time; with no password it generates one and prints it once. Without an identity
and without `ADMIN_EMAIL` the instance refuses to start: an instance nobody can log into is not a
running instance.

The images are in [`DOCKER.md`](DOCKER.md).

## Developing against a local framework checkout

Until version 5 of `@volcanicminds/backend` is on the registry, `package.json` takes it from the
checkout next door (`file:../volcanic-backend`) and the lockfile records that link; at
publication it goes back to a registry range. `npm install` creates the link, then `postinstall`
runs `scripts/link-peers.mjs`, which collapses the peer dependencies (`drizzle-orm`, `pg`,
`bcrypt`, and the PGlite of the tests) onto that checkout's copies. The framework is imported from its `dist/`: after
changing it, run `npm run build` there.

The second step exists because a linked checkout is a symlink to a directory that has its own
`node_modules`, and Node resolves through the realpath: without it there are two copies of
Drizzle at the same version, a table built by one is a foreign object to the other, and the
error names two identical-looking paths. Installed from the registry the framework brings no
`node_modules` of its own and the problem does not exist.

## Logging in

The login is a flow ([`docs/AUTH_FLOW_V5.md`](../volcanic-backend/docs/AUTH_FLOW_V5.md)), and
`src/config/authFlows.ts` says which one: a password, or a code sent to the address on file; an
administrator may only use the password; TOTP for whoever enrolled it.

```bash
# cookie mode, the default: the flow credential travels in the auth_flow cookie
curl -c jar -b jar -X POST localhost:2230/auth/flow/start -H 'content-type: application/json' \
  -d '{"method":"email-otp","email":"someone@example.com"}'   # 202, a code is sent
curl -c jar -b jar -X POST localhost:2230/auth/flow/step  -H 'content-type: application/json' \
  -d '{"method":"email-otp","code":"12345678"}'               # 200, the session in the cookies
```

The two managers that make this work are the application's, in `src/services/auth.ts`: TOTP from
`@volcanicminds/tools/mfa`, and the delivery of sign-in codes on `@volcanicminds/tools/mailer` when
`SMTP_HOST` is set (`SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`). Without
`SMTP_HOST`, in development the codes go to the log and to an in-memory outbox the tests read; in
production there is no delivery, and the framework refuses to boot a flow that lists `email-otp`.
Users created by an administrator are active at once (`allow_admin_create_confirmed_users`), because
a code is only ever sent to a confirmed address.

The framework makes the tokens that confirm an address and that choose a forgotten password again, and
leaves the sending to the project. Here `src/middleware/postAuth.ts` and `postForgotPassword.ts` replace
its two empty hooks and send them on the same server, by `deliverAccountMail` in `src/services/auth.ts`.
The answer never waits for the mail: its time, or its failure, would say which addresses have an account.
`CONSOLE_URL` is the console whose page `/reset-password` the link of a forgotten password opens; without
it the mail carries the code alone.

A wrong password costs time and attempts because the framework's `rateLimit` plugin is on.
`src/config/plugins.ts` says why it holds no block for it, nor for `helmet` and `cors`.

## Where things are

| | |
|---|---|
| `src/tables/pg.ts` | this project's tables, built **per container**: Drizzle prints the schema name into the SQL, so a table object is the choice of container |
| `src/tables/index.ts` | `tablesFor(handle)`, with a cache keyed by the locator — the key matters, two tenants differ in nothing else |
| `src/services/base.service.ts` | the data-access pattern: bound to a handle, refusing to work without one, with a row-level-security hook the URL cannot argue with |
| `src/services/profile.service.ts` | the application's own facts about a user, in the application's own table |
| `src/api/profile/` | `GET` and `PUT /profile`: the caller's own profile, the user id taken from the token |
| `src/api/partners/` | thin controllers over the service, with the `manifest` hints the admin console reads |
| `src/services/semanticSearch.ts` | pgvector, inside the container the request resolved |
| `src/services/mcp.ts`, `src/api/mcp/` | the MCP server: its tools, and the `/mcp` route that hands each request to it with the caller's credential |
| `src/config/authFlows.ts`, `src/services/auth.ts` | how people log in, and the two managers the application brings for it |
| `migrations/` | two sets, `control` and `tenant`, each in `migrations/<set>/pg`, generated by `npm run db:generate` |

## Multi-tenant, and the console surface

`SAMPLE_TENANTS=header` makes this a multi-tenant deployment: one schema per tenant, the tenant in
`x-tenant-id`. Nothing else in this project changes, because the services already work on whichever
container the request resolved, being handed one instead of reaching for it.

`SAMPLE_MANIFEST=off` turns the admin console surface off, and with it `GET /admin/manifest` and the
platform's `GET /system/manifest`.

The two switches are independent on purpose: single or multi tenant, with or without a console, are
all supported shapes, and all four boot from here.

## Semantic search demo

`POST /search/index` and `POST /search/query`, built on `PgVectorStore` from
`@volcanicminds/tools`. With no AI provider configured they use a small local fallback embedder
so the demo runs offline. Any signed-in person may search, 60 times a minute and for at most 50
documents; only the role `custom` writes, 30 times a minute. Each tenant has an index of its own, in its
own schema, made at its first call. For real embeddings install `ai` (version 7, with `zod`) and the
provider's SDK, which `@volcanicminds/tools` leaves to its consumer, then set
`AI_EMBEDDING_PROVIDER`, a model and `EMBEDDING_DIM`. Postgres only: pgvector is a Postgres
extension, and the service says so rather than degrading into a slower approximation.

## MCP server

`POST /mcp` serves three tools over Streamable HTTP (MCP 2026-07-28, stateless), built with
`createMcpHandler` from `@volcanicminds/tools/mcp`: `my_profile`, `find_partners` and
`delete_partner`. An assistant connects with the credential of the person it acts for, a session
or an integration token, and the framework authenticates it as on any route. The tools then call
this API through `server.inject` with that same cookie or `Authorization` header, never with a
credential of their own: they see what the person sees and are refused what the person is refused.

```ts
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

const client = new Client({ name: 'my-assistant', version: '1.0.0' })
await client.connect(
  new StreamableHTTPClientTransport(new URL('http://localhost:2230/mcp'), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } }
  })
)
const { content } = await client.callTool({ name: 'my_profile', arguments: {} })
```

In cookie mode the header carries integration tokens only; a session travels in its cookie, as for
any other client.

- **Step-up.** Deleting partners requires a recent login (`freshAuth` on both `DELETE` routes). An
  integration token gets `STEP_UP_NOT_AVAILABLE`, a session older than `STEP_UP_MAX_AGE`
  `STEP_UP_REQUIRED`, and the client receives it as the tool's error. The admin console asks for the
  confirmation itself.
- **Browsers.** The origins in `CORS_ORIGINS` are admitted; any other `Origin` gets 403 before a tool
  runs, as the specification asks against DNS rebinding. `*` admits no browser here, and a client that
  sends no `Origin` (a desktop or server-side assistant) is not affected.
- `GET` and `DELETE /mcp` answer 405: they were the session operations of the 2025 revisions.

## Scripts

```bash
npm run dev              # tsx watch
npm start                # tsx
npm run build && npm run prod

npm run db:generate      # regenerate migrations/control from src/tables/entry/control.pg.ts
npm run db:generate:tenant
npm run db:migrate

npm test                 # the three suites below
npm run test:full        # unit, and end to end over HTTP: login, mails, CRUD, refusals, MCP
npm run test:tenants     # two tenants, and the limit on wrong passwords
npm run test:search      # the semantic-search service alone
npm run check-all        # lint + type-check
```

`npm test` needs no server and reads no `.env`: the database is Postgres inside the process, and what the
suites stand on is in `test/setup.ts`. `DATABASE_URL=... npm test` runs them on a server with pgvector,
in schemas of their own (`sample_test`, `sample_platform_test` and two tenants) that each run drops and
makes again. CI (`.github/workflows/ci.yml`) does that, with the backend and the tools checked out next
to this repository.

More info on [Volcanic Backend - GitHub](https://github.com/volcanicminds/volcanic-backend)
