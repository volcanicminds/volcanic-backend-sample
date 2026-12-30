# CLAUDE.md — volcanic-backend-sample

> **App consumer di riferimento** dello stack Volcanic Minds (NON una libreria). Pacchetto privato
> `volcanic-backend-sample` v5.0.0, allineato a `@volcanicminds/backend` **v5**. Il suo lavoro è
> dimostrare che la guida di migrazione è completa: ogni punto in cui risulta insufficiente si
> corregge nella guida, non solo qui.

## Stack e convenzioni

- **Node >= 26**, **ESM puro** (NodeNext), import con `.js`, TypeScript 6, ESLint 10, Prettier.
- A differenza delle librerie, **il sorgente è in `src/`** (le librerie usano `lib/`). Entry `index.ts`, build `tsc` → `dist/`.
- Dipendenze: `@volcanicminds/backend` e `@volcanicminds/tools` da `file:../` finché la 5 non è sul
  registro (alla pubblicazione tornano a un intervallo del registro), più le peer del data layer:
  `drizzle-orm`, `pg`, `bcrypt`. Per il server MCP: `@modelcontextprotocol/server` 2 e
  `zod` 4 (gli schemi dei tool); `@modelcontextprotocol/client` solo nelle devDependencies, per i test.
- **`npm install`** crea il link al checkout, poi `postinstall` lancia `scripts/link-peers.mjs`, che
  collassa quelle peer sulle copie del checkout del framework. Serve perché il checkout linkato è un
  symlink con un proprio `node_modules` e Node risolve dal realpath: senza, ci sono due copie di Drizzle
  della stessa versione e il type-check fallisce su tipi con due percorsi identici. Il framework si
  importa dal suo `dist/`: dopo una modifica, `npm run build` nel backend.
- **Niente decoratori, niente `reflect-metadata`**: le tabelle sono Drizzle e i tipi si leggono dal codice.

## Comandi

```bash
npm run dev          # tsx watch index.ts (--env-file .env)
npm start            # tsx index.ts
npm run build        # tsc -> dist/   |  npm run prod (gira da dist/)
npm run db:generate  # rigenera migrations/control da src/tables/entry/control.pg.ts
npm run db:migrate   # applica lo schema: passo di deploy, non di avvio
npm test             # le tre suite: test:full, test:tenants, test:search
npm run test:full    # unit ed e2e su HTTP con un solo tenant
npm run test:tenants # due tenant (SAMPLE_TENANTS=header)
npm run test:search  # solo il servizio di ricerca semantica
npm run check-all    # lint + type-check  <-- prima di committare
```

Per l'avvio serve un Postgres 18 con pgvector, sempre in Docker: il comando è nel `README.md`. I test non
chiedono un server: senza `DATABASE_URL` girano su PGlite, un motore del framework
(`control.engine: 'pglite'`, Postgres nel processo per sviluppo e test) rifiutato in produzione con un
blocco `tenants`, perché una sola connessione non isola i tenant sotto concorrenza. Con `DATABASE_URL`
`test:full` e `test:tenants` girano su quel server e **cancellano gli schemi che usano**
(`DISPOSABLE` in `test/setup.ts`); `test:search` resta su PGlite.

## Struttura reale (`src/`)

- `index.ts` — bootstrap in tre passi **e in quest'ordine**: `preload()`, `startDataLayer()`,
  `startServer({ ...layer, mfaManager, challengeDeliveryManager })`, con i due manager di
  `src/services/auth.ts` (TOTP e consegna dei codici di accesso, su SMTP o, in sviluppo, a log e in
  una casella in memoria che i test leggono). `preload()` non è opzionale: è ciò che legge `config/general.ts` dentro
  `global.config`, da cui il data layer prende i blocchi `control` e `tenants`. Senza, il data layer non
  trova configurazione e ripiega in silenzio sui propri default, cioè su un altro database.
- `src/tables/` — le tabelle di questo progetto: `pg.ts` (fabbrica per locator), `enums.ts`,
  `index.ts` (`tablesFor(handle)` con cache **per locator**), `entry/` (moduli statici per drizzle-kit).
  **Convenzione**: `src/tables/` per le tabelle Drizzle, `src/schemas/` per gli schemi JSON di Fastify.
  `schemas` non si può rinominare perché è il nome che il loader del framework cerca.
- `migrations/{control,tenant}/pg`: SQL committato; il runner legge `migrations/<set>/pg`
  (`migrationSets()` in `@volcanicminds/backend/db`) e una cartella mancante non è un errore, è un insieme vuoto. Il framework
  porta le migrazioni delle **sue** tabelle e il runner legge la sua cartella prima di questa.
- `src/services/`: `base.service.ts` (pattern dati), `partner.service.ts`, `profile.service.ts`,
  `semanticSearch.ts`, `mcp.ts` (i tool MCP e il chiamante: `server.inject` con il cookie o
  l'`Authorization` della richiesta, mai una credenziale di servizio).
- `src/api/{hello,mcp,partners,profile,rawbody,search,upload}/`: moduli con `routes.ts` + `controller/`.
  Le due `DELETE` dei partner hanno `freshAuth`.
- `src/config/` — `general` (blocchi `control`/`tenants`, `manifest`), `plugins`, `roles`, `tracking`,
  `authFlows` (password o codice via email per identificarsi, l'admin solo con password): i soli
  nomi che il framework carica. Un file con un altro nome qui non lo legge nessuno.
- `src/utils/context.ts` — `container(req)` e `userContext(req)`.
- `src/schemas/` — JSON Schema. `src/hooks/`, `src/middleware/`, `src/schedules/`.

## Pattern dati: Service Layer legato al contenitore

I controller sono sottili e passano il contenitore al servizio:

```typescript
// src/api/partners/controller/partner.ts
const { headers, records } = await partnerService.on(container(req)).findAll(userContext(req), req.data())
```

- `container(req)` è `req.tenant ?? req.control`, e **non esiste un terzo caso**: una rotta che arriva
  senza contenitore lancia. Un ripiego le farebbe leggere lo schema di un altro tenant.
- `BaseService.on(handle)` costruisce le tabelle **per quel contenitore**: Drizzle scrive il nome dello
  schema nell'SQL, quindi scegliere un contenitore è scegliere un oggetto, non mutare una connessione.
- `applyPermissions(ctx, table)` restituisce una condizione che finisce in `extraWhere`, messa in AND
  **dopo** tutto ciò che l'URL ha chiesto, `_logic` compreso: nessun filtro scritto dal client la aggira.
  Una query con `extraWhere` non tiene lo statement in cache, perché la restrizione può cambiare da un
  utente all'altro: un servizio che fa override di `applyPermissions` rinuncia alla cache sulle liste
  (sulla lista dei partner vale circa il 20% di richieste al secondo, `docs/TUNING.md` del backend).
- Le tabelle del framework non si estendono (`docs/SCHEMA_V5.md` §6): i campi applicativi sull'utente
  stanno in `user_profile`, tabella di questo progetto. Ridefinire una tabella del framework rompe ogni
  sua migrazione futura, e la rottura arriva in fase di upgrade su un deployment già in produzione.

## Magic Query v5

Parametri riservati con underscore (`_page`, `_pageSize`, `_sort`, `_logic`), operatori senza la `s`
finale e con la `i` per l'insensibilità alle maiuscole, intervalli con `..`, `:raw` rimosso. Tabella di
corrispondenza completa in `volcanic-backend/docs/MAGIC_QUERY_V5.md` §9.

## Maturità

App di esempio con prove unit, e2e e su due tenant; la CI (`.github/workflows/ci.yml`) le esegue su
Postgres 18 con pgvector. Le prove coprono migrazioni, login, email degli account, CRUD dei partner,
Magic Query, cancellazione logica e MCP. Utile come scaffold e come prova della guida di migrazione, non come oracolo di ogni pattern.
