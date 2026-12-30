//
// Bring the control plane to the version this code expects.
//
// A deploy step: it applies committed SQL, in order, holding the lock of the schema, so two deploys may
// run it at once. A server refuses to boot on a control plane that is behind.
//
// For a fleet of tenants the command is `layer.migrateTenants({ snapshot })`: one code path for an
// operator at a terminal and for a deploy script running unattended.
//
// The configuration comes from `preload()`, the same door `index.ts` uses, and not from
// importing `src/config/general.ts` directly: that file alone is the project's layer, without
// the framework defaults it is merged over.
//
import { preload } from '@volcanicminds/backend'
import { start as startDataLayer } from '@volcanicminds/backend/db'

const run = async () => {
  await preload()
  const layer = await startDataLayer(global.config.options)
  try {
    const { migrations, version } = await layer.migrateControl()
    console.log(`control plane at version ${version || 'none'}, ${migrations.length} migrations applied now`)
  } finally {
    await layer.shutdown()
  }
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
