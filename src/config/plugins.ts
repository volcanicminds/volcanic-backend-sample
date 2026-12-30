'use strict'

//
// Fastify plugins. Every entry here **replaces** the framework's entry of the same name,
// whole: the loader reads the framework's file first and this one after, keyed by plugin name.
//
// So the way to keep a framework default is to not write the block at all, and three are left out on
// purpose. `rateLimit` is on, and the login's limits are applied by it alone: switched off, anybody may
// try passwords as fast as the server answers. `helmet` is on too. `cors` reads its allowlist from
// `CORS_ORIGINS` and grants credentials only against a real allowlist; a block here would take the boot
// check's protection with it, and a wildcard with credentials is refused by every browser.
//
export default [
  {
    name: 'multipart',
    enable: true,
    options: {
      limits: {
        fieldNameSize: 100, // Max field name size in bytes
        fieldSize: 100, // Max field value size in bytes
        fields: 10, // Max number of non-file fields
        fileSize: 1000000, // For multipart forms, the max file size in bytes
        files: 1, // Max number of file fields
        headerPairs: 2000, // Max number of header key=>value pairs
        parts: 1000 // For multipart forms, the max number of parts (fields + files)
      }
    }
  },
  {
    name: 'rawBody',
    enable: true,
    options: {
      global: false,
      runFirst: true
    }
  }
]
