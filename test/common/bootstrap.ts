/* eslint-disable @typescript-eslint/no-explicit-any */
import { DISPOSABLE, SCHEMA } from '../setup.js'
import { preload, start as startServer } from '@volcanicminds/backend'
import { start as startDataLayer } from '@volcanicminds/backend/db'
import { Client } from 'pg'
import { challengeDeliveryManager, mfaManager } from '../../src/services/auth.js'

let server: { close: () => Promise<void> } | null = null
let layer: { migrations: any; shutdown: () => Promise<void> } | null = null

/** Every run on a server from nothing. */
async function dropSchemas(connectionString: string) {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    for (const schema of DISPOSABLE) await client.query(`DROP SCHEMA IF EXISTS ${client.escapeIdentifier(schema)} CASCADE`)
    // The framework makes the schema of a tenant; the one of the control plane has to be there.
    await client.query(`CREATE SCHEMA ${client.escapeIdentifier(SCHEMA)}`)
  } finally {
    await client.end()
  }
}

/** Postgres inside the process, with the extension the search needs. */
async function embedded() {
  // Imported here, as the framework does: mocha loads a suite with `require`, and a static import would
  // be of the CommonJS build, another class than the one the framework opens.
  const { PGlite } = await import('@electric-sql/pglite')
  const { vector } = await import('@electric-sql/pglite-pgvector')
  const create = PGlite.create.bind(PGlite) as (options: any) => Promise<any>
  // `create` calls itself to lay the files down (`noInitDb`): that one is not the database.
  ;(PGlite as any).create = (options: any) => create(options?.noInitDb ? options : { ...options, extensions: { ...options?.extensions, vector } })
  const { control } = global.config.options as any
  control.engine = 'pglite'
  // Nobody else is in this database, so the schema that is always there does.
  control.schema = 'public'
  delete control.url
}

export async function startUp() {
  // The same order as index.ts, and for the same reason: the managers are values the data
  // layer returns, not singletons a module imports. A test that assembled them differently
  // would be testing an application the sample does not ship.
  await preload()
  if (process.env.DATABASE_URL) await dropSchemas(process.env.DATABASE_URL)
  else await embedded()
  layer = await startDataLayer()
  await layer.migrateControl()
  server = await startServer({ ...layer, mfaManager, challengeDeliveryManager: challengeDeliveryManager() })
}

export async function tearDown() {
  await server?.close()
  server = null
  // Give the pools back explicitly. Mocha runs with --exit, but a suite that relies on that
  // to close its connections is a suite that hides a leak in the application.
  await layer?.shutdown()
  layer = null
  // No process.exit here: it would mask test failures (always exit 0) and
  // truncate the reporter. Mocha is run with --exit to close lingering handles.
}

export function buildTasks() {
  const taskToSkip = (process.env.MOCHA_SKIP_TASK || '').toLowerCase().split(',')

  return {
    unit: !taskToSkip.includes('unit'),
    e2e: !taskToSkip.includes('e2e')
  }
}
